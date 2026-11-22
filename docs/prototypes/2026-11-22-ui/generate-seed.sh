#!/usr/bin/env bash
# 生成本次设计探索用的随机种子（96 位字母数字）。
# 仅用于新的探索；已有 seed.txt 时不要覆盖，否则设计决策无法复现。
set -euo pipefail
python - <<'PY'
import secrets
import string

alphabet = string.ascii_letters + string.digits
print("".join(secrets.choice(alphabet) for _ in range(96)))
PY
