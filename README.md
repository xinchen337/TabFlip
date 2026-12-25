# TabFlip

TabFlip 在当前 Chrome 窗口内按最近访问顺序切换标签页。默认快捷键为 macOS Control + A，其他平台 Alt + A。轻按切回上一页，按住显示面板。按 Tab 或方向键选择，松开修饰键确认，Esc 取消。Chrome 受限页面直接切回上一页。

## 本地测试与打包

需要 Node.js 22、npm 和 Python 3.9 或更高版本，无需安装第三方依赖。

- 使用 `npm test` 运行自动化测试。
- 版本号在 manifest.json 和 package.json 中保持一致，修改后用 `npm install --package-lock-only --ignore-scripts` 同步锁文件。
- 使用 `npm run build` 先测试，再生成并校验 dist 下的 ZIP 和同名解压目录。
- 打开 Chrome 扩展程序管理页，停用旧测试版，开启开发者模式，加载 dist 下的同名解压目录。不要把整个开发目录作为发布包。
- 上传商店前，确认版本号、权限说明、隐私披露和变更记录。打包命令不会提交或发布。

## 调试工具

分别运行以下命令。保存参数只会更新工具内的 JSON，正式版需要单独应用并验证。

| 命令 | 本机地址 | 用途 |
| --- | --- | --- |
| npm run motion | http://127.0.0.1:4176 | 动效时长与曲线 |
| npm run glass | http://127.0.0.1:4186 | 玻璃材质 |
| npm run bounce | http://127.0.0.1:4196 | 面板与选中框回弹 |

调试页复用 content 下的面板，使用模拟标签页。材质实验页使用本地背景，实际扩展使用当前网页背景。回弹参数以 tools/bounce/saved-bounce.json 为最后调整记录，优先于早期动效实验记录。

## 发布检查

检查轻按、长按、连续切换、鼠标选择、取消后的焦点、关闭目标页、分屏、深浅模式和受限页面。检查滚动及页面内容变化后预览是否更新。截图仅暂存于浏览器会话，发布包不包含调试工具、源图、测试、文档和历史安装包。

## 隐私与许可

TabFlip 自动生成当前标签页可见区域的缩略图，其中可能包含敏感信息。了解数据用途、保存时间和清理方式，请阅读[隐私政策（中文 / English）](https://xinchen337.github.io/TabFlip/privacy/)。

项目代码采用 [MIT 许可证](LICENSE)。随附的 Geist 字体遵循 [SIL Open Font License 1.1](assets/fonts/LICENSE.txt)。
