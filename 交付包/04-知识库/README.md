# 宝宝辅食小助手 · 初始知识库（v0.1.0）

> 供后续应用开发完成后集成使用。**本库不与任何应用代码耦合**，可独立维护、独立验真。

## 目录结构

```
knowledge-base/
├── data/                  # 唯一事实源（机器可读 JSON，全部 UTF-8 无 BOM）
│   ├── citations.json     # 证据台账：每条来源的标题/机构/年份/URI/获取方式/层级
│   ├── foods.json         # 食物本体种子集（营养值、过敏原、窒息风险、特殊禁忌）
│   ├── allergen_families.json   # 过敏原家族（含 IUIS 前缀）
│   ├── cross_reactivity.json    # 交叉反应谱系
│   ├── choking_shapes.json      # 窒息风险形态（与过敏分离的独立红线）
│   ├── growth_standards.json    # 生长双标准（WS/T 423-2022 + WHO 2006）
│   ├── seasonal.json            # 地域应季窗口（等待用户地域后填充）
│   ├── gb_standards.json        # GB 10769 / GB 22570
│   └── rules.json               # 喂养规则（决策层规则引擎的唯一事实源）
├── verify/
│   ├── anchors.json       # 锚点表：36 个必须与原始来源一致的基准值
│   └── verify.js          # 验真脚本（零依赖，node 直接运行）
├── 验真报告.md            # 人工可读的验真结论与 L3 待复核清单
└── README.md              # 本文件
```

## 状态机（应用端必须遵守）

每个"事实单元"（含 `value + status + citations` 的对象）有四种状态：

| 状态 | 含义 | 应用端渲染规则 |
|---|---|---|
| `ready` | 通过 L1 溯源 + L2 交叉对拍 | 可以展示为建议 |
| `review_required` | 通过 L1，等待 L3 临床复核 | 默认隐藏；仅作引用可展示 |
| `draft` | 单一二手来源 | 不展示，仅后台可见 |
| `excluded` | 来源未补齐 | **禁止渲染、禁止参与任何计算**，value 必须为 `null` |

**发布门槛**：接 AP 应用代码前，必须满足
- `node verify/verify.js` 全部 PASS；
- 所有 `review_required` 条目经注册营养师/儿科医生签字（记录签字人与日期后把 status 改为 `ready`，不得跳过）。

## 验真方法

```bash
cd knowledge-base
node verify/verify.js   # 39 项检查：36 锚点对拍 + 状态机 + 跨文件完整性
```

- 锚点值全部来自：Europe PMC 官方摘要 API（LEAP/EAT/PETIT）、USDA FoodData Central API 实测、官方通报口径（GB 10769）、指南转载互证（中国六准则）。
- 数值有冲突时**以锚点为准**，改库不改锚点；若锚点本身需要更新，必须在 `验真报告.md` 记录变更理由。

## 当前版本已知边界

1. 应季数据（`seasonal.json`）为空——等待用户回答"所在省市"（PRD 第4问）。
2. 蜂蜜、汞限值、桦树花粉-水果/乳胶-水果交叉反应、GB 22570 处于 `excluded`——在补齐一手来源前应用端不得出现相关结论。
3. 中国食物成分表（第6版）未购买——营养值暂以 USDA FDC 对拍值 + 待录字段并存。
4. 食谱层（120-150 道）不在本库范围——本库是"规则与食材底线"，食谱是上层内容，必须引用本库字段生成。