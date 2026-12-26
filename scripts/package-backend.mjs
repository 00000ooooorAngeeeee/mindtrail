// 打包后端 app-image（specs 自包含打包 Phase 1 / 设计文档 §4.2、§4.5）。
// 目标：把 fat jar 打包成带 bundled JRE 的 app-image（backend/target/trailmind-backend/），用户无需预装 Java。
// 流程：
//   1) 解压 fat jar（BOOT-INF/classes + BOOT-INF/lib + META-INF/MANIFEST.MF）供 jdeps 分析（fat jar 嵌套 lib，jdeps 不自动展开）；
//   2) 读 MANIFEST.MF 的 Main-Class（Spring Boot 3.2+ 为 org.springframework.boot.loader.launch.JarLauncher）；
//   3) jdeps --print-module-deps 计算所需 JDK 模块，合并反射/SPI 兜底模块（EXTRA_MODULES）；
//   4) jlink 生成最小 JRE（backend/target/jre，--strip-debug --no-header-files --no-man-pages）；
//   5) jpackage --type app-image 产出 app-image（bundled JRE + 图标 branding/icon.ico）。
// 图标约定：改 branding/icon.ico 后重跑本脚本即替换 exe 图标；图标缺失时自动生成占位（buildPlaceholderIco）。
// 前置：backend/target/trailmind-backend-<版本>.jar 已由 `npm run build`（mvn package）产出；本机装 JDK 21+（jdeps/jlink/jpackage；17 打不出可运行 runtime）。
// 用法：node scripts/package-backend.mjs
import { spawnSync } from 'node:child_process'
import { chmodSync, closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BACKEND = path.join(ROOT, 'backend')
const TARGET = path.join(BACKEND, 'target')
// 从根 package.json 解析当前版本对应的后端 fat jar 名，避免每次升版漏改硬编码。
export function resolveBackendJarName(root) {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  return `trailmind-backend-${pkg.version || '0.0.0'}.jar`
}

const APP_NAME = 'trailmind-backend'
const MAIN_JAR = resolveBackendJarName(ROOT)
const JAR = path.join(TARGET, MAIN_JAR)
const JRE = path.join(TARGET, 'jre')
const JPACKAGE_INPUT = path.join(TARGET, 'jpackage-input')
const APP_IMAGE = path.join(TARGET, 'trailmind-backend')
const ICON = path.join(ROOT, 'branding', 'icon.ico')

const JAVA_VERSION = '21'

// jdeps 静态分析可能遗漏的「反射/SPI 动态加载」模块（Spring Boot + sqlite-jdbc + JGit + Java2D PNG）。
// 若冷启仍报 ClassNotFoundException，在此补充后重跑 jlink。
export const EXTRA_MODULES = [
  'java.sql',           // HikariCP 反射加载 org.sqlite.JDBC（DriverManager/Connection）
  'java.naming',        // Spring 的 JNDI 反射
  'java.management',    // Spring Boot / Logback JMX
  'jdk.unsupported',    // sun.misc.Unsafe（若干依赖库反射）
  'jdk.crypto.ec',      // TLS 椭圆曲线（未来 HTTPS）
  'java.security.jgss', // 安全认证兜底
  'java.desktop',       // MindmapPngRenderer 的 Java2D PNG 整图导出
  'java.logging',       // JUL（JGit / Logback 桥）
  'jdk.localedata',     // 中文 Locale 数据（日期/数字格式化，SPI 不随 requires 传递）
  'java.net.http',      // HttpClient（Spring 部分路径可选）
]

// —— 纯函数（单测覆盖：scripts/test/package-backend.test.mjs）——

// 从 MANIFEST.MF 文本解析 Main-Class。
// Spring Boot 3.2+ 为 org.springframework.boot.loader.launch.JarLauncher；3.0–3.1 为 org.springframework.boot.loader.JarLauncher。
export function readMainClass(manifestText) {
  const m = /^Main-Class:\s*(\S+)\s*$/m.exec(manifestText)
  if (!m) throw new Error('MANIFEST.MF 缺少 Main-Class 属性')
  return m[1]
}

// 解析 `jdeps --print-module-deps` 输出（逗号/空白分隔模块名）为数组，仅保留 JDK 模块。
export function parseModuleDeps(stdout) {
  return [...new Set(String(stdout).split(/[\s,]+/).map((s) => s.trim()).filter((s) => /^(java\.|jdk\.|javafx\.)/.test(s)))]
}

// 合并多组模块为去重、排序列表（jlink 会再补传递 requires 的模块，故只需根集 + 反射兜底）。
export function mergeModules(...groups) {
  return [...new Set(groups.flat().map((s) => s.trim()).filter(Boolean))].sort()
}

// 构造 jlink 参数（不依赖具体 jdeps/jlink 可执行路径，便于单测）。
export function buildJlinkArgs({ output, modules }) {
  return ['--strip-debug', '--no-header-files', '--no-man-pages', '--add-modules', modules.join(','), '--output', output]
}

// 构造 jpackage 参数（--type app-image：无需 WiX/签名，产出目录而非安装包）。
export function buildJpackageArgs({ dest, inputDir, name, mainJar, mainClass, runtimeImage, icon, javaOptions }) {
  return [
    '--type', 'app-image',
    '--name', name,
    '--dest', dest,
    '--input', inputDir,
    '--main-jar', mainJar,
    '--main-class', mainClass,
    '--runtime-image', runtimeImage,
    '--icon', icon,
    '--java-options', javaOptions,
  ]
}

// 从候选 JDK 目录名中挑选打包用 JDK：优先 preferred=21，其次「比 21 新的最小版本」（如 25）。
// **绝不回退到更旧的 JDK**：后端 pom 声明 Java 21（class 文件版本 65），用 JDK 17 的 jlink/jpackage
// 打出的运行时无法加载该字节码（jdeps 也会直接报 Unsupported class file major version）——
// 2026-11 修复：原实现「无 21 回退 17」，在本机只剩 jdk-17/jdk-25 时必然产出不可启动的后端 app-image。
export function preferJdkDir(names, preferred = 21) {
  const major = (n) => {
    const m = /(?:jdk[-\s]*|temurin[-\s]*|msopenjdk[-\s]*|openjdk[-\s]*|zulu[-\s]*)(\d+)/i.exec(n)
    return m ? Number(m[1]) : 0
  }
  const exact = names.filter((n) => major(n) === preferred).sort()
  if (exact.length) return exact[0]
  const higher = names
    .filter((n) => major(n) > preferred)
    .sort((a, b) => major(a) - major(b) || String(a).localeCompare(String(b)))
  return higher[0] ?? null
}

// 解析 JDK `release` 文件里的 JAVA_VERSION（如 JAVA_VERSION="25"），无匹配返回 0。
export function parseJdkMajor(releaseText) {
  const m = /JAVA_VERSION="(\d+)/.exec(String(releaseText || ''))
  return m ? Number(m[1]) : 0
}

// 生成占位 ICO（单图 32×32 32bpp BGRA，含 AND 掩码全 0=不透明）。返回 Buffer。
export function buildPlaceholderIco({ size = 32, rgb = [40, 116, 166] } = {}) {
  const [r, g, b] = rgb
  const xorBytes = size * size * 4
  const andBytes = Math.ceil(size / 8) * size // AND 掩码每行 4 字节对齐
  const dibSize = 40 + xorBytes + andBytes
  const buf = Buffer.alloc(6 + 16 + dibSize)
  // ICONDIR
  buf.writeUInt16LE(0, 0) // reserved
  buf.writeUInt16LE(1, 2) // type=icon
  buf.writeUInt16LE(1, 4) // count=1
  // ICONDIRENTRY
  buf.writeUInt8(size, 6) // width（32 直接写 32）
  buf.writeUInt8(size, 7) // height
  buf.writeUInt8(0, 8) // colorCount
  buf.writeUInt8(0, 9) // reserved
  buf.writeUInt16LE(1, 10) // planes
  buf.writeUInt16LE(32, 12) // bitCount
  buf.writeUInt32LE(dibSize, 14) // bytesInRes
  buf.writeUInt32LE(22, 18) // imageOffset
  // BITMAPINFOHEADER
  const p = 22
  buf.writeUInt32LE(40, p + 0) // headerSize
  buf.writeInt32LE(size, p + 4) // width
  buf.writeInt32LE(size * 2, p + 8) // height = XOR + AND
  buf.writeUInt16LE(1, p + 12) // planes
  buf.writeUInt16LE(32, p + 14) // bitCount
  buf.writeUInt32LE(0, p + 16) // compression BI_RGB
  buf.writeUInt32LE(xorBytes, p + 20) // imageSize（XOR 区大小）
  buf.writeInt32LE(0, p + 24) // xPelsPerMeter
  buf.writeInt32LE(0, p + 28) // yPelsPerMeter
  buf.writeUInt32LE(0, p + 32) // clrUsed
  buf.writeUInt32LE(0, p + 36) // clrImportant
  // XOR 像素（自底向上，每像素 BGRA）
  let o = p + 40
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      buf.writeUInt8(b, o)
      buf.writeUInt8(g, o + 1)
      buf.writeUInt8(r, o + 2)
      buf.writeUInt8(255, o + 3)
      o += 4
    }
  }
  // AND 掩码紧随 XOR，Buffer.alloc 已零填充（全 0 = 不透明）
  return buf
}

// —— 编排（环境相关，不做单测）——

function run(cmd, args, opts = {}) {
  console.log(`\n[package-backend] ${cmd} ${args.join(' ')}`)
  const r = spawnSync(cmd, args, { stdio: 'inherit', windowsHide: true, ...opts })
  if (r.status !== 0) process.exit(r.status ?? 1)
  return r
}

// 捕获子进程 stdout 到文件（用文件 fd 而非管道，规避沙箱命名管道 EPERM，见 docs/11 §13）。
function capture(cmd, args, outFile) {
  console.log(`\n[package-backend] ${cmd} ${args.join(' ')}`)
  const fd = openSync(outFile, 'w')
  try {
    const r = spawnSync(cmd, args, { stdio: ['ignore', fd, 'inherit'], windowsHide: true })
    if (r.error) throw r.error
    if (r.status !== 0) process.exit(r.status ?? 1)
  } finally {
    closeSync(fd)
  }
  return readFileSync(outFile, 'utf8')
}

function resolveJdkBin() {
  if (process.env.TRAILMIND_JDK_HOME) return path.join(process.env.TRAILMIND_JDK_HOME, 'bin')
  const bases = ['C:\\Program Files\\Java', 'C:\\Program Files\\Eclipse Adoptium', 'C:\\Program Files\\Microsoft', 'C:\\Program Files\\Zulu']
  const found = []
  for (const base of bases) {
    if (!existsSync(base)) continue
    for (const n of readdirSync(base)) {
      const bin = path.join(base, n, 'bin')
      if (/^(jdk|temurin|msopenjdk|zulu)/i.test(n) && existsSync(path.join(bin, 'jlink.exe'))) found.push({ name: n, bin })
    }
  }
  const need = Number(JAVA_VERSION)
  const pick = preferJdkDir(found.map((f) => f.name), need)
  if (pick) return found.find((f) => f.name === pick).bin
  // JAVA_HOME 兜底同样要求 >= 21：更旧的 JDK 打不出能跑本项目字节码的运行时。
  if (process.env.JAVA_HOME) {
    const home = process.env.JAVA_HOME
    let major = 0
    try {
      major = parseJdkMajor(readFileSync(path.join(home, 'release'), 'utf8'))
    } catch { /* 缺 release 文件时按不可用处理 */ }
    if (major >= need) return path.join(home, 'bin')
    throw new Error(`JAVA_HOME 指向 JDK ${major || '未知'}（${home}），本项目需 JDK ${need}+；请安装并设置 TRAILMIND_JDK_HOME`)
  }
  throw new Error(`未找到 JDK ${need}+（含 jlink）：请安装 JDK ${need} 或更高版本，或用 TRAILMIND_JDK_HOME 指向其根目录`)
}

function ensureIcon() {
  if (existsSync(ICON)) return
  mkdirSync(path.dirname(ICON), { recursive: true })
  writeFileSync(ICON, buildPlaceholderIco())
  console.log(`[package-backend] 已生成占位图标 ${path.relative(ROOT, ICON)}（可替换为自定义 ico 后重跑）`)
}

// 旧的构建产物（jre/app-image/input）先改名挪到 target/.stale-*，由 mvn clean 统一回收。
// 不在脚本里递归删除上千个文件：既避免误删风险，也让 package-backend 可重复执行（重命名是 O(1)）。
function rotateIfExists(p) {
  if (!existsSync(p)) return
  renameSync(p, path.join(TARGET, `.stale-${Date.now()}-${path.basename(p)}`))
}

function main() {
  if (!existsSync(JAR)) {
    console.error(`[package-backend] 缺少 ${JAR}，请先运行 npm run build`)
    process.exit(1)
  }

  const bin = resolveJdkBin()
  const jdeps = path.join(bin, 'jdeps.exe')
  const jlink = path.join(bin, 'jlink.exe')
  const jpackage = path.join(bin, 'jpackage.exe')
  const jarTool = path.join(bin, 'jar.exe')
  console.log(`[package-backend] 使用 JDK：${path.dirname(bin)}`)

  // 1) 解压 fat jar 的 BOOT-INF（classes + lib）+ MANIFEST，供 jdeps 分析（fat jar 嵌套 lib jdeps 不自动展开）。
  // 解压目录按 jar 的 mtime 命名：换 jar 就是新目录，天然无 stale 文件；旧目录由 mvn clean 统一回收，
  // 因此不需要「对上百个文件做递归删除」这种危险动作（构建中间产物 ≠ 用户数据）。
  const exploded = path.join(TARGET, `exploded-${Math.round(statSync(JAR).mtimeMs)}`)
  mkdirSync(exploded, { recursive: true })
  run(jarTool, ['xf', JAR, 'BOOT-INF/classes', 'BOOT-INF/lib', 'META-INF/MANIFEST.MF'], { cwd: exploded })

  // 2) 读 Main-Class（Spring Boot 各版本 loader 类名不同，从 MANIFEST 读取最稳）
  const manifestText = readFileSync(path.join(exploded, 'META-INF', 'MANIFEST.MF'), 'utf8')
  const mainClass = readMainClass(manifestText)
  console.log(`[package-backend] Main-Class = ${mainClass}`)

  // 3) jdeps 分析所需 JDK 模块（递归跟随 classpath 依赖）
  const libDir = path.join(exploded, 'BOOT-INF', 'lib')
  const classPath = readdirSync(libDir).filter((f) => f.endsWith('.jar')).map((f) => path.join(libDir, f)).join(path.delimiter)
  const depsFile = path.join(TARGET, 'jdeps-modules.txt')
  const depsOut = capture(jdeps, [
    '--ignore-missing-deps', '--print-module-deps', '--multi-release', JAVA_VERSION, '--recursive',
    '--class-path', classPath, path.join(exploded, 'BOOT-INF', 'classes'),
  ], depsFile)
  const modules = mergeModules(parseModuleDeps(depsOut), EXTRA_MODULES)
  console.log(`[package-backend] jlink 模块（${modules.length}）：${modules.join(',')}`)

  // 4) jlink 生成最小 JRE
  rotateIfExists(JRE)
  run(jlink, buildJlinkArgs({ output: JRE, modules }))

  // 5) jpackage 出 app-image（input 目录只放主 jar，避免把 target 下 jre/exploded 一并打包）
  rotateIfExists(JPACKAGE_INPUT)
  mkdirSync(JPACKAGE_INPUT, { recursive: true })
  copyFileSync(JAR, path.join(JPACKAGE_INPUT, MAIN_JAR))
  rotateIfExists(APP_IMAGE)
  ensureIcon()
  run(jpackage, buildJpackageArgs({
    dest: TARGET,
    inputDir: JPACKAGE_INPUT,
    name: APP_NAME,
    mainJar: MAIN_JAR,
    mainClass,
    runtimeImage: JRE,
    icon: ICON,
    javaOptions: '-Dserver.port=17860',
  }))

  // jpackage 把启动 exe 标记为只读（Windows DeleteFile 会拒绝只读文件）——
  // 不清除的话，下一次 `npm run package` 的 `mvn clean` 会在删除 target/trailmind-backend/trailmind-backend.exe 时失败，
  // 表现为「第二次打包必挂、只能手工删 target」。2026-11 修复。
  try { chmodSync(path.join(APP_IMAGE, `${APP_NAME}.exe`), 0o644) } catch { /* 非关键：失败只影响后续 clean */ }

  // 解压中间产物（exploded-<mtime>）保留：由 mvn clean 回收，避免递归删除上百文件（见步骤 1 注释）
  console.log(`\n[package-backend] 完成：app-image 位于 ${APP_IMAGE}（bundled JRE，用户无需预装 Java）`)
}

// 仅作为入口脚本时执行（被 import 单测时不触发打包）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
