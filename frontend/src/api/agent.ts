// 本机 MCP 接入信息接口（设置页「AI 自动记录接入」卡片数据源）。
import { get } from './client'

export interface AgentSetupInfo {
  serverName: string
  nodeCommand: string
  scriptPath: string
  apiUrl: string
  ruleTemplate: string
}

export function getAgentSetup(): Promise<AgentSetupInfo> {
  return get<AgentSetupInfo>('/agent/setup')
}
