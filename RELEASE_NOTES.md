## v1.2.65 — 思考久的模型不再 5 分钟就被打断，等待时间可以自己设

### 中文

#### 桌面端与网页版

- **AI 等待时间放宽到 20 分钟**：以前 AI 连续 5 分钟一个字都没传回来，就会被当成卡住、自动停止，思考时间很长的模型常常想到一半就被打断。现在默认等 20 分钟。
- **可以自己设置**：「设置 → API配置」里新增「AI 最长等待时间」，可选 5 分钟到 2 小时；不改就按默认的 20 分钟。
- 开启联网搜索时，第一轮回答、搜索和最终回答分别计时，不再共用同一个时限。
- 真的等不到回复时，提示会说明可以去哪里把等待时间调大。
- 「代理地址」前的小图标重新和文字排在同一行。
- 帮助页补充了「AI 最长等待时间」的说明。

#### 安卓端

- 本次没有功能变化，安装包版本号同步更新。

---

### English

#### Desktop and Web

- **AI wait time raised to 20 minutes**: previously, if the AI sent nothing back for 5 minutes in a row, it was treated as stuck and stopped, so models that think for a long time were often cut off halfway. The default wait is now 20 minutes.
- **Adjustable**: **Settings -> API Config** has a new **Max wait for AI** option, from 5 minutes to 2 hours; if you leave it alone, the 20-minute default applies.
- With web search on, the first reply, the searches and the final answer are timed separately instead of sharing one time limit.
- When a reply really doesn't arrive, the message now tells you where to raise the wait time.
- The small icon in front of **Proxy URL** sits on the same line as its label again.
- The Help page now describes **Max wait for AI**.

#### Android

- No feature changes in this release; the app version number is updated to match.
