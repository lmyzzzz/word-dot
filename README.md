# 词点 WordDot

Chrome / Edge 扩展，基于 WXT、Manifest V3 和 Lit。青绿色、细描边、侧栏导航与衬线英文题字参考 cyez-ls101 工作台。

## 安装

1. 解压 Chromium 安装包。
2. 打开 Chrome 的 `chrome://extensions` 或 Edge 的 `edge://extensions`。
3. 打开「开发者模式」，点击「加载已解压的扩展程序」，选中含有 `manifest.json` 的文件夹。
4. 点击扩展图标可查词或打开阅读工作台。已打开的网页需要刷新一次。

支持 Chromium 134 及以上。打开阅读工作台的「试读短文」，选中 `develop` 即可试用。收藏后，阅读其他页面时出现同词或已知词形会高亮，点击可查看笔记。生词本记录阅读语境，支持检索、复习和 CSV 导出。

PDF 阅读器可打开本机文件。网页 PDF 可通过工具栏打开，浏览器会请求相应站点的访问权限。只有图片的扫描件需要先添加可搜索文本层。

英汉词典、笔记和复习数据在本机。在线翻译只在点击「在线翻译」时发送当前词，默认使用 MyMemory，也可切换到 LibreTranslate。AI 可在设置中填入兼容 OpenAI Chat Completions 的 Base URL、模型和密钥，点击词卡里的 AI 功能时才发送选中的词和例句。

## 悬停和词典

1.1.0 默认启用悬停查词。鼠标停留 450 毫秒后，网页和扩展 PDF 阅读器会显示中英双语词卡。可以在设置中关闭悬停或调整延时。若从旧版升级，将文件解压覆盖到原扩展目录，再到浏览器扩展管理页重新加载并刷新网页，即可继续使用原有生词本。

英英词典可以在单张词卡内临时切换，也可以在设置中更改默认词典。Open English WordNet 2025 内置 74,004 个英文词头，Webster’s Unabridged 历史版内置 98,059 个。Oxford Dictionaries 通过官方接口按词查询，需要自己的 App ID、App Key 和对应环境的访问权限。也可在词卡内点击链接打开牛津学习词典网站。生词本和复习页会按需查出所选词典的英文释义。

## 从源码构建

使用 Node.js 22.13+。

```sh
npm ci
npm run check
npm run build
```

构建结果位于 `.output/chrome-mv3/`。开发时可运行 `npm run dev`，打包可用 `npm run zip`。

内置词典含 58,226 个词条，源自 [ECDICT](https://github.com/skywind3000/ECDICT/tree/39cfb9672c0906b63569e0453c2e6abfb9ab182a)。如需重新生成，下载该版本的 `ecdict.csv` 后运行 `python scripts/dictionary.py <CSV 文件路径>`。ECDICT 和 PDF.js 的许可证位于 `public/licenses/`。

