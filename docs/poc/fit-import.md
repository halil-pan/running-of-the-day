# POC：FIT 导入可行性

- 状态：POC 完成，未实现产品功能
- 日期：2026-12-09
- 关联：[Issue #6](https://github.com/halil-pan/running-of-the-day/issues/6)
- 验证环境：macOS arm64、Node `26.13.0`、npm `11.20.0`、微信开发者工具 `2.02.2611301`、基础库 `3.18.2`、`@garmin/fitsdk` `21.223.0`
- 验证边界：只跑开发者工具模拟器，**没有 iOS / Android 真机数据**；第 4 节的耗时与内存是 **Node 代理**，不是小程序运行时；第 3 节的文件大小上限未在真机验证。

## 结论

1. `@garmin/fitsdk` 的 decoder **能在小程序运行时跑通**，但**不能直接「构建 npm」**：开发者工具的 npm 打包器使用 acorn `6.1.1`，无法解析 fitsdk 的私有类字段（`#field`）和 `??`，产物缺少模块，运行时报 `module ... is not defined`。先把它预打包成 ES2017 CommonJS 后，模拟器成功解析真实 FIT。
2. 解析器不需要 Node `Buffer` / `fs`；需要 `TextDecoder` / `TextEncoder`。开发者工具 `3.18.2` 自带这两个全局对象，真机是否自带未验证；缺失时可用约 1–2 KB 的 UTF-8 polyfill 补上。
3. 包体：只打包 decoder 并 minify 后 **+431 KiB**，主包合计约 **505 KiB / 2 MiB**，**不需要分包**。
4. `wx.chooseMessageFile` 文档没有声明文件大小上限；开发者工具模拟器**忽略 `extension` 过滤**，只按 `type` 打开文件选择器。真机入口、扩展名过滤与大小上限均未验证，必须在产品侧按文件名和 `size` 再做一次校验。
5. 马拉松级解析（Node 代理）：2.21 MB / 40,000 条 record 用 fitsdk 约 **235–242 ms**、峰值 RSS **219 MB**；0.83 MB / 15,000 条约 **94 ms**、峰值 **166 MB**。同样文件用自研最小解析器约 **33 ms / 91 MB** 与 **12 ms / 72 MB**。
6. 轨迹抽稀：42.195 km、15,000 个轨迹点，投影到 700 × 300（24 px 内边距）后，Douglas-Peucker `ε = 1 px` 保留 **117 点**，视觉上与原轨迹无差别；40,000 点保留 170 点。Canvas 只需画百余段折线。

**建议：首版自研最小 FIT reader，只读 `file_id` / `record` / `session` / `lap` / `activity`，不把 fitsdk 作为运行时依赖。** fitsdk 可以留在 Node 测试里做对照实现。理由见文末。

## 素材

| 文件               | 来源                                                                                                                                                | 大小        | 内容                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------- |
| `Activity.fit`     | Garmin 官方仓库 [`garmin/fit-javascript-sdk/test/data/Activity.fit`](https://github.com/garmin/fit-javascript-sdk/blob/main/test/data/Activity.fit) | 94,096 B    | 3,601 条 record、1 个 session、1 个 lap，CRC 正确 |
| `marathon-15k.fit` | 用 fitsdk `Encoder` 生成，1 Hz、42.195 km、4 h 12 min                                                                                               | 870,311 B   | 15,000 条 record，含心率/步频/海拔/跑姿字段       |
| `marathon-40k.fit` | 同上，更长采样                                                                                                                                      | 2,320,311 B | 40,000 条 record，用于 2–4 MB 档位                |

SHA-256：

```text
949a238e1bb75c3684479785f76fa9a16888bb394518844248f488171d591387  Activity.fit
dbd302cd71303681c17118372e9c8a52d0812be6d0e3dcc74bf0197d8f895e5a  marathon-15k.fit
48e0965c647d24f64eba2e75d78387fa3f3bad5ab8cdaa22c2a7003b79b1056a  marathon-40k.fit
```

生成脚本使用 fitsdk `Encoder`，时间基准是 FIT epoch（1989-12-31），不是 Unix epoch；第一版实现要特别注意这一点。

> POC 脚本、生成的 `.fit` 和预打包产物都在提交前删除，避免把 3 MB 测试数据、vendored 解析器和临时依赖带进仓库。复现命令见附录。

## 1. 小程序运行时能否跑 fitsdk

### 1.1 直接「构建 npm」：失败

在独立 scratch 小程序里安装 `@garmin/fitsdk@21.223.0`，调用开发者工具内置的 npm 打包器（`packnpm.js` 的 `packNpmManually`，与「构建 npm」使用同一个 `packJs` 流程；CLI `build-npm` 在本机因 AppID 校验没跑通，因此直接调用了该模块）。构建器能识别 ESM 并逐个改写 `import` / `export`，但 acorn 解析失败，日志如下（节选）：

```text
parse js file .../src/crc-calculator.js failed: Unexpected character '#' (19:4)
parse js file .../src/decoder.js failed: Unexpected character '#' (42:4)
parse js file .../src/encoder.js failed: Unexpected character '#' (25:13)
parse js file .../src/stream.js failed: Unexpected character '#' (17:4)
parse js file .../src/utils.js failed: Unexpected token (18:31)
```

- `crc-calculator.js`、`decoder.js`、`encoder.js`、`stream.js` 使用私有类字段（`#crc`、`#stream` 等）。
- `utils.js` 使用 `??`。
- 开发者工具 `2.02.2611301` 的打包器内置 **acorn 6.1.1**，最高只到 ES2019。

构建仍然「成功」并写出 `index.js`，但把解析失败的文件当成外部依赖：

```text
//miniprogram-npm-outsideDeps=["./crc-calculator.js","./decoder.js","./encoder.js","./stream.js","./utils.js"]
```

运行时报：

```text
module 'miniprogram_npm/@garmin/fitsdk/crc-calculator.js' is not defined
require args is './crc-calculator.js'
```

所以「开启构建 npm → 直接 import」这条路当前不可用，且失败是静默的，适合在文档里明确禁止。

### 1.2 预打包成 ES2017 CommonJS：成功

用 esbuild 把 decoder 需要的入口打包成单个 CJS 文件，并降到 ES2017：

```sh
npx esbuild entry.js \
  --bundle --format=cjs --platform=neutral --main-fields=main,module \
  --target=es2017 --minify \
  --outfile=miniprogram/vendor/fitsdk.js
```

`entry.js` 只导出 `Decoder`、`Stream`、`Utils`、`Profile`。`target=es2017` 会把私有字段、`??` 等语法降级。小程序里用普通 `require('./vendor/fitsdk.js')` 加载。

在开发者工具模拟器（基础库 `3.18.2`，iPhone 12/13 Pro）解析 `Activity.fit`：

```json
{
  "env": {
    "TextDecoder": "function",
    "TextEncoder": "function",
    "Buffer": "undefined",
    "process": "undefined",
    "BigInt": "function",
    "DataView": "function",
    "WeakRef": "function"
  },
  "bytes": 94096,
  "isFit": true,
  "integrity": true,
  "recordMesgs": 3601,
  "sessionMesgs": 1,
  "lapMesgs": 1,
  "ms": 43
}
```

两次运行分别为 41 ms、43 ms。说明：

- **不需要 `Buffer` / `fs`**。源码里没有 Node 内置模块引用；`Stream.fromBuffer` 只是接受 `Uint8Array` 的命名，不是 Node `Buffer`。
- **需要 `TextDecoder` / `TextEncoder`**。`stream.js` 在实例化时创建 `TextDecoder`，`mesg-definition.js` 在模块顶层创建 `TextEncoder`。开发者工具 `3.18.2` 两者都有；真机未验证。
- 在无 `Buffer` / `process` / `require` 的 `vm` 沙箱里验证：不注入 codec 时直接 `TextEncoder is not defined`；注入约 1–2 KB 的 UTF-8 `TextDecoder`/`TextEncoder` polyfill 后成功解出 3,601 条 record。因此如果老基础库/真机缺少这两个对象，polyfill 成本很低。
- `BigInt` 只用于 64-bit 字段；开发者工具支持。真机老引擎是否支持未验证；最小 reader 可以完全不用 64-bit 类型。
- fitsdk 是 ESM-only（`"type": "module"`），小程序侧最终拿到的是 CJS bundle；产品代码不要直接 `import '@garmin/fitsdk'`。

### 1.3 结论

| 问题                        | 结论                                                                 |
| --------------------------- | -------------------------------------------------------------------- |
| 需要 Node `Buffer` / `fs`？ | 不需要                                                               |
| 直接构建 npm 可用？         | 不可用（acorn 6.1.1 解析失败，产物损坏）                             |
| 预打包后可用？              | 可用，模拟器解析真实 FIT 成功                                        |
| 需要 polyfill？             | 需要 `TextDecoder` / `TextEncoder`；devtools 3.18.2 自带，真机未验证 |
| 真机可用？                  | **未验证**                                                           |

## 2. 包体

当前仓库 `miniprogram/` 原始文件合计 **92,828 B**。用 esbuild 对 TS 做 `minify` 估算（wxml/wxss 还没有算工具侧的压缩）后约 **75,940 B**。

fitsdk 相关体积：

| 项                                 |      字节 |     KiB | 说明                                 |
| ---------------------------------- | --------: | ------: | ------------------------------------ |
| fitsdk 包解包                      | 1,470,993 | 1,436.5 | 含 `.d.ts`、README、LICENSE          |
| 其中 JS 源码                       | 1,138,070 | 1,111.4 | `profile.js` 一个文件就 1,042,755 B  |
| 直接构建 npm 的 `index.js`（损坏） | 1,046,613 | 1,022.1 | 仅 1 个包，但缺 5 个模块             |
| 上述 `index.js.map`                | 1,265,656 | 1,236.0 | 如果上传会额外占用包体               |
| esbuild decoder-only，未压缩       |   921,986 |   900.4 | `Decoder`/`Stream`/`Utils`/`Profile` |
| esbuild decoder-only，minify       |   441,169 |   430.8 | 主方案                               |
| esbuild 全量，minify               |   453,851 |   443.2 | 加上 `Encoder` 只多 12 KiB           |
| 上述 minified gzip                 |    65,217 |    63.7 | 仅作参考，包体限制不看 gzip          |
| 主包合计（75,940 + 441,169）       |   517,109 |   505.0 | 2 MiB 的 **24.7%**                   |

- 微信主包上限按 **2 MiB = 2,097,152 B** 计算：minified decoder 方案占 24.7%，**不需要分包**。
- 即使不 minify，75,940 + 921,986 = 997,926 B（约 47.6%），也仍在 2 MiB 内；但直接把 npm 产物连 source map 一起放进去（75,940 + 1,046,613 + 1,265,656 = 2,388,209 B）会超过 2 MiB 的 113.9%，所以不能原样搬运。
- `lazyCodeLoading` 已开启，但 fitsdk 会进入主包；如果以后加地图、图片等资源，431 KiB 的余量需要继续观察。**当前不需要分包**。

## 3. `wx.chooseMessageFile`

官方文档：[wx.chooseMessageFile](https://developers.weixin.qq.com/miniprogram/dev/api/media/image/wx.chooseMessageFile.html)，类型定义在 `miniprogram-api-typings` `lib.wx.api.d.ts`（`ChooseMessageFileOption` / `ChooseFile`）。

### 3.1 API 接受什么

```ts
wx.chooseMessageFile({
  count: 1, // 必填，0～100
  type: 'file', // 'all' | 'video' | 'image' | 'file'，默认 'all'
  extension: ['fit'], // 2.6.0+，仅 type === 'file' 时有效
  success(res) {
    // res.tempFiles: Array<{ name, path, size, type, time }>
    // size 单位为 B，time 在开发者工具中不支持
  },
});
```

- `type: 'file'` 表示「除图片和视频之外的文件」，`.fit` 可以选。
- `extension` 从 **2.6.0** 起支持；每一项不能是空字符串；默认不过滤。
- 返回的是**本地临时文件路径**，不是持久文件；需要自己读取并在完成后 `unlink`。
- 入口限制：用户要先把 `.fit` 发到微信会话（常用「文件传输助手」），再从聊天里选；小程序不能直接扫描本地文件系统。

### 3.2 大小限制

- 官方 API 文档**没有声明大小上限**，只返回 `size`。
- 开发者工具模拟器实现（`wx_chooseFile`）没有大小检查，也没有使用 `extension`：它只把 `type` 映射成 `*/*`、`video/*`、`image/*`，然后打开原生文件选择器。因此**在开发者工具里 `extension: ['fit']` 不会过滤文件**，扩展名过滤必须在 `success` 里按 `name` 自己校验。
- 真机 `chooseMessageFile` 的可用性、扩展名过滤、单文件大小上限：**未验证**。微信聊天文件本身的客户端上限也没有在小程序文档里给出，不应写进产品承诺。
- 产品侧建议：读取前先判断 `size`，超过自定上限（例如 5 MB）直接提示；再按 `name.toLowerCase().endsWith('.fit')` 校验。FIT 常见为几十 KB 到几 MB，2–4 MB 的马拉松文件在合理范围内。

## 4. 解析耗时与内存（Node 代理）

环境：Node `v26.13.0`，macOS arm64，`--expose-gc`，每个文件单独进程；峰值 RSS 用 `/usr/bin/time -l` 的 `maximum resident set size` 读取。**这是 Node 代理，不是小程序运行时，也不是真机。**

| 文件               |    大小 | record 数 |                     fitsdk 耗时 | fitsdk 峰值 RSS | 最小 reader 耗时 | 最小 reader 峰值 RSS |
| ------------------ | ------: | --------: | ------------------------------: | --------------: | ---------------: | -------------------: |
| `marathon-15k.fit` | 0.83 MB |    15,000 |                         93.8 ms |        165.7 MB |          12.3 ms |              71.7 MB |
| `marathon-40k.fit` | 2.21 MB |    40,000 | 235.2 ms（3 次中位数 241.5 ms） |        218.8 MB |          33.0 ms |              90.9 MB |

- 空 Node 进程 baseline 峰值 RSS 约 **48.7 MB**；上表是含 runtime 的总峰值。
- fitsdk 在 40k 文件上额外堆内存约 **+72.6 MB**（解析后仍保留整个 `messages` 对象），主要来自 40,000 个 record 对象和 25 个字段。
- 最小 reader 只保留 `file_id` / `record` / `session` / `lap` / `activity` 的少量字段，40k 的堆内存约 16.5 MB。
- 小程序运行时没有实测大文件：把 870 KB FIT 以 base64 塞进测试小程序后，开发者工具没有启动到 `onLaunch`（原因未定位，可能是包体/JS 文件大小或 base64 解码限制），因此**不给出小程序运行时的 2–4 MB 数据**。94 KB 的真实文件在模拟器里是 41–43 ms。
- 真机上 V8/JSC、内存上限、GC 策略都不同，低端 Android 上的峰值可能更差；产品应设置文件大小/点数上限，并在导入后立刻释放原始 `ArrayBuffer` 与消息对象。

## 5. 轨迹抽稀

用解析出的 `record.positionLat` / `positionLong`（半圆 → 度），按等距圆柱投影到 **700 × 300**、内边距 24 px 的 Canvas 区域，保持长宽比。42.195 km 的 15k 文件约 **31 m/px**。

Douglas-Peucker（在投影后的像素坐标上算距离）保留点数：

|       ε | 15,000 点（42.195 km） | 40,000 点（2.21 MB） |
| ------: | ---------------------: | -------------------: |
| 0.25 px |                    237 |                  353 |
|  0.5 px |                    137 |                  292 |
| 0.75 px |                    129 |                  185 |
|    1 px |                **117** |              **170** |
|  1.5 px |                     89 |                  156 |
|    2 px |                     65 |                  143 |
|    3 px |                     63 |                   86 |

等距采样：

|  间隔 | 15,000 点 | 40,000 点 |
| ----: | --------: | --------: |
|  5 px |       272 |       305 |
|  8 px |       171 |       191 |
| 12 px |       115 |       128 |
| 20 px |        70 |        78 |

- 推荐 **Douglas-Peucker，ε = 1 px**：42 km / 15k 点保留 **117 点**；40k 点保留 170 点。
- 把抽稀结果渲染到 700 × 300 的 SVG/PNG 做过目视检查，1 px 的折线与原始 15,000 点轨迹基本重合，环形与转折都在；2 px 只剩 65 点，细节会明显减少（未单独目视）。
- Canvas 只需要 `moveTo` + 100 多次 `lineTo`，绘制量可以忽略；未在真机测 Canvas 帧率。
- 抽稀阈值直接定义在像素空间，Canvas 尺寸变化时要按新的投影重新抽稀；不要把「117 点」当成固定常量写死。

## 建议：fitsdk 还是自研最小 reader

**首版建议自研最小 reader，只读 `file_id` / `record` / `session` / `lap` / `activity`。**

|          | `@garmin/fitsdk`                                                        | 自研最小 reader                                                           |
| -------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 包体     | 431 KiB minified（decoder-only）                                        | **4.4 KiB minified / 1.9 KiB gzip**                                       |
| 依赖策略 | 需要 vendored bundle，违背 ADR 0001 的零运行时依赖；直接构建 npm 不可用 | 保持零依赖                                                                |
| 40k 解析 | 235–242 ms                                                              | **28–33 ms**                                                              |
| 峰值 RSS | 219 MB                                                                  | **91 MB**                                                                 |
| 协议覆盖 | 完整（developer fields、subfields、所有 message、CRC）                  | 只覆盖首版需要的 message 和字段                                           |
| 维护风险 | Garmin 维护，但需跟随 ESM/语法变化重新打包                              | 自己维护，必须覆盖压缩时间戳、大小端、developer field 跳过、数组字段、CRC |

最小 reader 的实现边界（POC 里验证过）：

- 文件头 12/14 字节、`.FIT` 标识、文件 CRC；
- message definition（含 developer field 定义，数据区按 `size` 跳过）；
- data message、normal header 与 compressed timestamp header；
- 大小端、`scale` / `offset`、`date_time` → `Date`、半圆 → 度；
- 只映射 `file_id`、`record`、`session`、`lap`、`activity` 的字段；未知 message 只按 size 跳过，不构造对象。

建议把 fitsdk 只放在 Node 侧测试/生成样本中做对照，不进入小程序包。若产品更看重协议完备性，则采用「esbuild 预打包 + 最小化」方案，并更新 ADR 0001 记录运行时依赖的例外；不要直接依赖「构建 npm」。

## 风险

1. **真机未验证**：`TextDecoder` / `TextEncoder`、`BigInt`、内存上限、iOS JSC 与 Android V8 差异都只在开发者工具里确认过。首版必须做 iOS + Android 真机回归。
2. **`chooseMessageFile` 行为不明**：文档没有大小上限；开发者工具忽略 `extension`；真机的过滤、临时文件生命周期、聊天文件上限都未验证。入口还必须依赖用户先发到会话，体验有损。
3. **FIT 变体**：真实设备可能写 compressed timestamp、developer fields、多 session/lap、无 GPS 的室内跑、数组字段；最小 reader 任一处理不当都会错位。必须用 CRC 和边界检查，失败时保留手动录入。
4. **时间与时区**：FIT 时间戳从 1989-12-31 起算；`startTime` 可能是 UTC 语义，设备也可能写 `localTimestamp`。跨时区、夏令时会偏一小时，需要测试并明确展示规则。
5. **内存与低端机**：2–4 MB / 数万点，fitsdk 在 Node 上已经要 200 MB 峰值；小程序内存更紧张。应限制文件大小与点数，解析后立即释放原始 buffer，并只保留抽稀后的轨迹。
6. **包体余量**：431 KiB 的 fitsdk 占主包约四分之一；后续再加资源可能逼近 2 MiB。自研方案基本消除这一风险。
7. **隐私**：轨迹是敏感位置数据。只本地解析、不上传、不写日志；解析完成 `unlink` 临时文件；海报不标数据来源。
8. **格式范围**：TCX / GPX 是 XML，解析成本更低，但不在本 POC 范围；如果首版同时支持，需要另一套 reader 与测试样本。

## 附录：复现要点

临时脚本、生成样本、vendored bundle 和 scratch 小程序工程都在提交前删除；`poc/` 目录已不存在。复现时按下面步骤在仓库外或临时目录重建：

1. `npm i @garmin/fitsdk@21.223.0 esbuild`。
2. 用 fitsdk `Encoder` 逐条写 `record`（1 Hz，42.195 km，FIT epoch 从 1989-12-31 起算），`close()` 得到 `Uint8Array` 后落盘；分别生成 15k / 40k 条。
3. Node 代理：`new Decoder(Stream.fromBuffer(u8)).read({ convertTypes: true, applyScaleAndOffset: true, expandComponents: true, expandSubFields: true })`；外部用 `/usr/bin/time -l` 读 `maximum resident set size`，重复 3 次取耗时中位数。
4. 无 Node 全局对象的验证：把 fitsdk 预打包成 CJS，放进 `vm` context（不注入 `Buffer` / `process` / `require`），先在无 `TextDecoder` / `TextEncoder` 时观察 `TextEncoder is not defined`，再注入 UTF-8 codec 重跑。
5. 轨迹抽稀：把 lat/lon 按等距圆柱投影到 700 × 300、24 px padding 的像素坐标，再跑 Douglas-Peucker / 等距采样。
6. 预打包 decoder（入口只导出 `Decoder` / `Stream` / `Utils` / `Profile`）：

```sh
npx esbuild entry.js --bundle --format=cjs --platform=neutral \
  --main-fields=main,module --target=es2017 --minify \
  --outfile=build/fitsdk.min.cjs
```
