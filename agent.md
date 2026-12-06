# Beni Choreo 开发导航

这个仓库可以独立运行。Python 服务从本地目录提供浏览器原生 ES 模块、机器人模型和仿真运行文件。日常修改集中在 `studio/` 和根目录的 Python 文件。产品用法、示例曲目和上游出处见 [README](README.md)。

## 运行和验证

从仓库根目录启动。uv 根据 `choreo.py` 文件头的依赖声明准备 Python 3.13 环境。前端直接由服务提供，修改 JS 后刷新页面即可。

```sh
uv run --script choreo.py --open
```

服务地址为 `http://127.0.0.1:8770/`。只读请求 `GET /api/state` 返回当前会话，`driveIssue` 说明设备为何尚不能驾驶。检查配对、起身、连续输入、松手归中和重连时，可以运行仓库自带的模拟传输测试。

```sh
uv run --no-project --python 3.13 --with aiortc==1.14.0 --with eclipse-zenoh==1.10.2 --with 'protobuf>=6' python -m unittest -v test_robot
```

验证编舞改动时，用独立浏览器配置打开[《最炫民族风 · 乐句编舞》2:23](http://127.0.0.1:8770/?song=zuixuan-phrase&at=143#dance)。试听到 2:27 的起句，对照波形、舞步重音和模拟姿态。改一格舞步的强度后刷新，检查编辑值是否保留，再试跳一个候选，检查原舞谱是否仍在。真机动作测试由现场操作者在「真机执行」中启动。

## 按问题找代码

| 要改什么 | 从哪里开始 |
| --- | --- |
| 页面入口、导航、连接面板 | [choreo.py](choreo.py) 提供 HTTP 路由。`/assets/` 映射到 `studio/`。[start.js](studio/start.js) 在加载 [app.js](studio/app.js) 前恢复作品，动作库在模块初始化时读取自定义动作。 |
| 波形、选区和踩点 | [dance-trim.js](studio/dance-trim.js) 管入点、出点和试听。[dance_beats.py](dance_beats.py) 运行 Beat This! 和 SuperFlux。[dance-intervals.js](studio/dance-intervals.js) 用 `danceIntervals` 分组，用 `fitSteps` 安排组内换步。 |
| 自动配舞和手动替换 | [dance-editor.js](studio/dance-editor.js) 的 `movementCandidates` 收集动作，`createOptions` 生成三版，`applyOption` 将选中的方案写入时间线。[dance-match.js](studio/dance-match.js) 负责候选评分和相邻区间衔接，[dance-rhythm.js](studio/dance-rhythm.js) 对齐姿态峰值，[dance-style.js](studio/dance-style.js) 估计音乐和动作强度。 |
| 加一个动作或舞段 | [dance-moves.js](studio/dance-moves.js) 定义基础动作六轴曲线和固件动作。[dance-library.js](studio/dance-library.js) 组合同时发生的动作层。[motion-studio.js](studio/motion-studio.js) 的 `groupTemplates` 定义按顺序播放的舞段。[choreo-library.js](studio/choreo-library.js) 从同一份动作库生成分类列表。 |
| 仿真与真机表现不同 | [dance-physics-worker.js](studio/dance-physics-worker.js) 采样 MuJoCo 与 ONNX 策略，[dance-physics.js](studio/dance-physics.js) 显示结果。真机动作从 [app.js](studio/app.js) 进入 [robot.py](robot.py) 的 `hold` 或 `button`，经 [beni_protocol.py](beni_protocol.py) 编码。[beni_version.py](beni_version.py) 处理配对和 WebRTC 信令。 |

## 两个容易改错的地方

**时间单位。** 舞步的 `clip.start` 是从 0 开始的拍位置，可以有小数。`score.beats[i]` 是第 `i` 拍在原曲中的秒数，裁剪范围与细拍也按原曲秒数保存。转换用编辑器现有的 `beatAt` 和 `timeAt`。改曲速或拖动入点后仍需保留用户手打的点。调整组内节奏时，核对动作最低点或最高点落在何时，只检查片段起点容易漏掉一拍偏差。

**舞谱兼容。** `persistClips` 按动作 ID 保存相对内置舞谱的修改，`loadEdits` 在打开时合并。已发布的动作 ID 和舞步 ID 会被旧作品引用。音频文件在 IndexedDB，编辑记录在 localStorage。「保存作品包到项目」才会通过 [migration.js](studio/migration.js) 和 [works.py](works.py) 写入 `works/*.zip`。改作品格式时，用旧包在空白配置里恢复一次，再保存、重开并核对音频与区间。
