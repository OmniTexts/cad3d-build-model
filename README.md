# cad3d-build-model

`cad3d-build-model` 是一个面向 Codex 的开源 Skill，用于检查 DWG/DXF 图纸、调用 CAD3D 工具链生成 GLB，并把单位、图层、语义识别、建模假设和无法自动处理的问题整理成可审查的报告。

它不在大模型中重新实现 CAD 解析或三维建模算法。核心转换由确定性的 CLI 和 Modeler 完成，Codex 负责调用工具、读取结构化报告、定位问题并组织必要的重试。

> 当前输出定位是方案评审级三维模型，不是施工级 BIM，也不能替代建筑、结构或消防专业复核。

## 架构

```mermaid
flowchart LR
  A["DWG / ASCII DXF"] --> B["@omnitexts/cad3d-cli"]
  B --> C["drawing.json"]
  B --> D["drawing.glb<br/>分层线框"]
  C --> E["@omnitexts/cad3d-modeler"]
  E --> F["semantic-model.json"]
  E --> G["modeling-report.json"]
  E --> H["model.glb<br/>PBR 实体模型"]
  H --> I["cad3d-viewer<br/>Three.js 在线评审"]
  J["cad3d-build-model Skill"] -. "编排、诊断、复核" .-> B
  J -. "读取报告并决定是否重试" .-> E
```

## 相关项目与框架

| 模块 | 主要职责 | 核心实现 | 主要输出 |
| --- | --- | --- | --- |
| [`@omnitexts/cad3d-cli`](https://github.com/OmniTexts/cad3d-cli) | 读取 DWG 或 ASCII DXF，统一坐标、单位、图层、图块和图元 | Node.js、LibreDWG WebAssembly、`dxf-parser`、Three.js | `drawing.json`、可选 `drawing.glb` |
| [`@omnitexts/cad3d-modeler`](https://github.com/OmniTexts/cad3d-modeler) | 根据闭合轮廓、图层、附近文字和 Profile 生成方案级实体 | Node.js、规则识别、JSON Schema、Three.js/GLB/PBR | `semantic-model.json`、`modeling-report.json`、`model.glb` |
| [`cad3d-viewer`](https://github.com/OmniTexts/cad3d-viewer) | 在浏览器本地读取 GLB，评审方案、图层、构件参数和展示材质 | Vite、Three.js、GLB extras、HDR、PBR、GTAO、SMAA | 不上传文件的在线三维评审界面 |
| `cad3d-build-model` | 让 Codex 编排上述工具，解释问题并执行有依据的修正 | Codex Skill、Node.js 编排脚本、诊断规则 | 完整产物目录和 `build-summary.json` |

核心算法不要求 LLM 参与。LLM 只处理工作流编排和诊断，不应静默虚构缺失的高度、楼层、门窗、用途或结构参数。

## 环境要求

- Codex Desktop、Codex CLI 或其他支持 Codex Skills 的环境；
- Node.js 20 或更高版本；
- npm、pnpm 或兼容的 Node.js 包管理器；
- 待处理的 `.dwg` 或 ASCII `.dxf` 文件。

先安装两个执行工具：

```bash
npm install --global @omnitexts/cad3d-cli@^0.2.0 @omnitexts/cad3d-modeler@^0.2.0
```

确认命令可用：

```bash
cad3d --version
cad3d-modeler --version
```

## 安装 Skill

### 使用 Codex Skill Installer

在 Codex 中输入：

```text
使用 $skill-installer 安装 https://github.com/OmniTexts/cad3d-build-model/tree/main/skills/cad3d-build-model
```

安装完成后，在下一个任务中即可使用 `$cad3d-build-model`。

### 手动安装

```bash
git clone https://github.com/OmniTexts/cad3d-build-model.git
mkdir -p ~/.codex/skills
cp -R cad3d-build-model/skills/cad3d-build-model ~/.codex/skills/
```

如果设置了 `CODEX_HOME`，请将 Skill 放入对应的 `skills` 目录。安装或更新后重新开始一个 Codex 任务，使 Skill 元数据被重新发现。

## 使用方法

在 Codex 中提供图纸路径和期望输出即可：

```text
使用 $cad3d-build-model 检查 /path/to/factory.dwg，生成分层线框 GLB、实体 GLB 和建模报告，并说明所有需要人工复核的问题。
```

也可以直接执行 Skill 内的编排脚本：

```bash
node ~/.codex/skills/cad3d-build-model/scripts/build-model.mjs factory.dwg \
  --output output/factory
```

只需要规范化数据和分层线框时：

```bash
node ~/.codex/skills/cad3d-build-model/scripts/build-model.mjs factory.dxf \
  --output output/factory \
  --linework-only
```

图纸单位缺失时，只有在标题栏、标注、项目规范或设计人员确认提供证据后才应覆盖单位：

```bash
node ~/.codex/skills/cad3d-build-model/scripts/build-model.mjs unitless.dwg \
  --output output/unitless \
  --units mm
```

## 输出结构

```text
output/factory/
├── build-summary.json
├── parse/
│   ├── drawing.json
│   └── drawing.glb
└── model/
    ├── semantic-model.json
    ├── modeling-report.json
    └── model.glb
```

建模状态包括：

- `ready`：没有需要披露的建模假设；
- `ready-with-assumptions`：可以用于方案评审，但必须同时查看假设和警告；
- `needs-review`：存在阻断性问题，应先修正单位、轮廓、图层、文字关联或 Profile。

## Skill 的诊断范围

Skill 会重点检查：

- 图纸单位、范围、图层、图块和不支持图元；
- 是否存在可用于实体化的闭合建筑轮廓；
- 厂房、仓库、办公楼、工棚和雨棚等用途文字能否与轮廓可靠关联；
- 标注面积与几何面积是否冲突；
- 一张总图中是否存在多个相互分离的方案或图框；
- 协议版本、方案区域、道路/绿地/红线等场地对象和 Viewer 展示提示是否完整；
- 高度、层数、屋顶和构件参数来自图纸、Profile 还是默认假设；
- GLB 文件头、产物路径和结构化报告是否完整。

详细问题代码与恢复建议位于 [`diagnostics.md`](skills/cad3d-build-model/references/diagnostics.md)，产物契约位于 [`contracts.md`](skills/cad3d-build-model/references/contracts.md)。

## 已知边界

- DWG 解码依赖 LibreDWG WebAssembly；复杂或特殊版本的 DWG 可能需要先另存为兼容 DWG 或 ASCII DXF。
- 线框 GLB 忠实表达可支持的 CAD 图元，但不会自动成为建筑实体。
- 实体模型依赖闭合轮廓、可靠单位和语义文字；缺少这些信息时必须保留假设或进入人工复核。
- 门窗、材质和结构构件属于规则化方案表达，不等同于施工图中的精确构造。
- 浏览器 Viewer 在本地内存中处理文件，不上传或持久化原始图纸；超大图纸仍可能受到浏览器内存限制。

## 仓库结构

```text
cad3d-build-model/
├── README.md
├── LICENSE
└── skills/
    └── cad3d-build-model/
        ├── SKILL.md
        ├── agents/openai.yaml
        ├── scripts/build-model.mjs
        └── references/
```

## 许可证

本项目使用 [GPL-2.0-only](LICENSE) 许可证。
