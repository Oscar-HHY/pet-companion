# Pet Companion — Privacy Policy

**Effective date:** December 24, 2026
**Contact:** bei.chen725@gmail.com

This Privacy Policy explains what information Pet Companion ("the App", "we") collects, how we use it, and what choices you have.

---

## 1. Information we collect

### 1.1 Information you provide
- **Account**: email address and password (password is stored only as a one-way hash by our authentication provider).
- **Profile**: nickname, profile picture (avatar), optional contact information, optional public email, automatically generated public handle (e.g. `pet_abc12345`).
- **Pet information**: pet name, species/breed, photo, status (idle / eating / sleeping etc.).
- **Health records you choose to enter**: symptom questionnaires, medical visit notes (clinic, visit date, diagnosis, treatment, medications, notes), photos of medical reports / lab sheets you choose to upload and the text read from them, vaccination records (vaccine name, date, dose number, next-due date), deworming records (type, date, next-due date), weight records.
- **AI Pet Assistant**: the questions you ask the assistant and its answers (chat history), and a count of how many AI requests you made (for daily usage limits).
- **Companion activity logs**: when you start/stop a walk, bath, or playtime session — including duration in seconds.
- **Affinity**: how many times a day you pat each pet in the widget or Live Activity, used to work out your affinity level.
- **Memory content**: diaries, photos, videos, and voice recordings ("memory echos") you upload.
- **Community content**: posts, comments, and chat messages you send to other users.
- **Social actions**: friend requests, friendships, users you block, content you report.
- **Reports you submit**: reason category and any optional details when you flag user-generated content.

### 1.2 Information collected automatically
- **Visit history**: when another logged-in user views your public profile, we record their user ID and timestamp so the "recent visitors" feature works.
- **Read state**: whether each chat message has been read.
- **Device permission state**: whether you granted Notifications and Photo Library permission (the actual photos remain on your device unless you choose to upload one).
- **Scheduled local notifications**: vaccination and deworming reminders are stored on your device via iOS's local notification system. They never leave your device.
- **Widgets and Live Activities**: your pet's name, pixel pictures and next due dates are copied to storage on your device that the app shares only with its own widget. This copy is not uploaded and is deleted when you sign out.

### 1.3 Information we do **not** collect
- No location data
- No advertising identifiers (IDFA/IDFV)
- No analytics SDK (no Firebase Analytics, no AppsFlyer, no Adjust, etc.)
- No ad networks
- No tracking across other apps or websites

---

## 2. How we use your information

We use the information above only to:
- Authenticate you and keep you signed in
- Display your profile, pets, health records, and memories to you
- Deliver messages, friend requests, and notifications between you and other users you have explicitly connected with
- Generate a 2D pixel-art avatar for your pet (see Section 4 — third-party AI processing)
- Read medical report photos you upload to pre-fill a medical record, and answer your questions in the AI Pet Assistant (see Section 4 — third-party AI processing; only after you agree in the App)
- Send local reminders for vaccinations and deworming you scheduled
- Moderate content reported by users (review and act on community reports)
- Comply with legal obligations (e.g., responding to lawful requests)

We do not sell your personal information. We do not use it for advertising.

---

## 3. How information is shared with other users

- Other users can see: your **nickname**, **avatar**, **public handle**, your **public posts and comments**, and any **chat messages** you send them directly.
- Other users **cannot** see: your email, password, contact information you've kept private, your health records, your pet's medical, vaccination or deworming history, your memory diaries, or your reports.
- Your "optional email" field is only visible to other users if you choose to fill it in. Leaving it blank keeps it private.

---

## 4. Third-party services we use

Pet Companion relies on a small number of trusted service providers:

| Service | What they receive | Purpose |
|---|---|---|
| **Supabase** (database, authentication, file storage, real-time messaging — hosted in Seoul, South Korea) | All data described in Section 1.1 and 1.2 | Stores and serves your data |
| **Volcengine Doubao Seedream API** (image generation) | The pet photo you choose, or your pet's existing pixel picture, when you generate a pixel-art avatar or pose, along with the prompt text (which can include breed and features). For a picture of two pets together: the pixel pictures of both pets | Generates the pixel-art images |
| **Volcengine Ark** (large language model API) | When you use the AI Pet Assistant: your question, recent chat history, pet profile, health records (incl. text read from report photos), activity log, Memory Palace diary text and video/voice titles. When you upload a medical report photo: that photo. When you tap "Write a note" in the monthly recap: your pet's name and that month's totals (number and length of activities, active days, first and last weight, and the number of vaccinations, dewormings and vet visits) | Generates assistant answers; reads report photos to pre-fill medical records; writes the monthly recap note. The assistant and report reading are used only after you agree in the App; the recap note is written only when you tap the button |
| **Apple** | Your app installation (the App is distributed via the Apple App Store); local notifications run through iOS system frameworks | App distribution and on-device notifications |

We do not share your data with any other third party. We do not transfer your data to advertisers or data brokers.

---

## 5. Data storage and security

- Data is encrypted in transit (TLS).
- Passwords are stored only as a one-way hash by Supabase Auth.
- Photos and other media are stored in Supabase Storage with per-user access controls (Row-Level Security).
- Your authentication session is stored on your device using iOS Secure Storage (Keychain-backed).
- We do not have your password and cannot recover it; you can reset it via the "Forgot password" flow.

---

## 6. Data retention and deletion

- We retain your data for as long as your account exists.
- You can delete any AI Pet Assistant conversation (and its messages) at any time from the conversation list on the assistant screen.
- You can delete your account at any time from inside the App: **Me → Delete Account**. This will permanently remove:
  - Your authentication account
  - Your profile and all the data described in Section 1.1
  - All photos, videos, audio, and media you uploaded
  - All comments and posts you authored
  - All chat messages you sent or received
  - Your AI Pet Assistant chat history and medical report photos
  - All friendships, block records, and visit history
- Content reports you submitted about other users are retained for moderation purposes.
- Account deletion is **irreversible**.

---

## 7. Your rights

Depending on where you live, you may have rights under privacy laws (such as GDPR in the EU, CCPA in California, or China's PIPL). These can include:
- The right to access the data we hold about you
- The right to correct inaccurate data
- The right to delete your data
- The right to data portability
- The right to object to processing

You can exercise the access, correction, and deletion rights directly inside the App. For any other request, contact us at bei.chen725@gmail.com.

---

## 8. Children's privacy

Pet Companion is not directed to children under 13 (or the equivalent minimum age in your jurisdiction). We do not knowingly collect personal information from children under 13. If you believe a child has provided us with personal information, please contact us and we will delete it.

---

## 9. International data transfers

Our backend (Supabase) is hosted in South Korea. The Seedream image-generation API and the Volcengine Ark AI API are operated from China. If you use Pet Companion from outside these regions, your data will be transferred to and processed in these countries. By using the App, you consent to this transfer.

---

## 10. Changes to this policy

If we materially change this policy, we will update the "Effective date" at the top and, where appropriate, notify you inside the App. Your continued use of Pet Companion after a change means you accept the updated policy.

---

## 11. Contact us

For any privacy question or request, email **bei.chen725@gmail.com**.

---

# 宠物伴侣 — 隐私政策

**生效日期：** 2026 年 12 月 24 日
**联系方式：** bei.chen725@gmail.com

本隐私政策解释「宠物伴侣」（以下简称"本应用"、"我们"）会收集哪些信息、如何使用，以及您拥有哪些权利。

---

## 1. 我们收集的信息

### 1.1 您主动提供的信息
- **账号**：邮箱与密码（密码仅以单向哈希形式由我们的认证服务存储）。
- **个人资料**：昵称、头像、可选联系方式、可选公开邮箱、自动生成的公开搜索 ID（如 `pet_abc12345`）。
- **宠物信息**：宠物名称、品种、照片、当前状态（待机 / 进食 / 睡眠等）。
- **您自行录入的健康记录**：症状问卷、就医记录（医院、就诊日期、诊断、治疗方案、用药、备注）、您选择上传的病历 / 化验单照片及从中识别出的文字、疫苗记录（疫苗名称、接种日期、剂次、下次到期日）、驱虫记录（类型、日期、下次到期日）、体重记录。
- **AI 宠物助手**：您向助手提出的问题及其回答（聊天记录），以及您的 AI 请求次数（用于每日用量限制）。
- **陪伴活动日志**：散步 / 洗澡 / 陪玩的开始 / 结束时间及时长（秒）。
- **回忆内容**：您上传的日记、照片、视频和语音（"回忆回响"）。
- **亲密度**：您每天在小组件或灵动岛上摸摸每只宠物的次数，用于计算亲密度等级。
- **社区内容**：您发送的帖子、评论、聊天消息。
- **社交行为**：好友请求、好友关系、屏蔽的用户、举报的内容。
- **您提交的举报**：举报原因和可选的补充说明。

### 1.2 自动收集的信息
- **访问记录**：当其他登录用户查看您的公开资料时，我们记录其用户 ID 和时间戳，用于"最近访客"功能。
- **已读状态**：每条聊天消息是否已读。
- **设备权限状态**：您是否授予了通知和相册权限（除非您主动上传，否则照片本身始终留在您的设备上）。
- **本地通知**：疫苗和驱虫提醒通过 iOS 系统本地通知机制存储在您的设备上，不会离开设备。
- **小组件与灵动岛**：宠物名字、像素形象和下一次到期日期会复制到设备上仅供本 App 及其小组件共用的存储空间。该副本不会上传，退出登录时会删除。

### 1.3 我们**不**收集的信息
- 位置信息
- 广告标识符（IDFA/IDFV）
- 第三方分析 SDK（无 Firebase Analytics、AppsFlyer、Adjust 等）
- 广告网络
- 跨应用或跨网站的追踪

---

## 2. 我们如何使用您的信息

我们仅将上述信息用于：
- 用户认证与登录会话维持
- 在应用内展示您的资料、宠物、健康记录与回忆
- 在您主动连接的好友之间传递消息、好友请求与通知
- 为您的宠物生成 2D 像素头像（详见第 4 节 — 第三方 AI 处理）
- 识别您上传的病历照片以预填就医记录，并在「AI 宠物助手」中回答您的问题（详见第 4 节 — 第三方 AI 处理；仅在您于 App 内同意后使用）
- 发送您自己安排的本地疫苗和驱虫提醒
- 处理用户举报（审核并对被举报内容采取行动）
- 遵守法律义务（例如响应合法的法律请求）

我们不出售您的个人信息，也不将其用于广告。

---

## 3. 信息如何与其他用户共享

- 其他用户可以看到：您的**昵称**、**头像**、**公开搜索 ID**、您的**公开帖子和评论**，以及您直接发送给他们的**聊天消息**。
- 其他用户**无法**看到：您的邮箱、密码、您选择不公开的联系方式、您的健康记录、宠物的医疗、疫苗或驱虫记录、回忆日记、您提交的举报。
- "可选邮箱"字段只有您主动填写后，其他用户才能看到。留空则保持私密。

---

## 4. 我们使用的第三方服务

宠物伴侣依赖少量受信任的服务提供商：

| 服务 | 接收的数据 | 用途 |
|---|---|---|
| **Supabase**（数据库、认证、文件存储、实时消息 — 服务器位于韩国首尔） | 第 1.1 与 1.2 节描述的所有数据 | 数据存储与服务 |
| **Volcengine 豆包 Seedream API**（图像生成） | 您生成像素头像或动作时选择的宠物照片或宠物已有的像素形象，以及提示词文本（可能包含品种和特征）；生成两只宠物的合照时：两只宠物的像素形象 | 生成像素图片 |
| **火山引擎 · 方舟**（大模型 API） | 使用 AI 宠物助手时：您的提问、近期聊天记录、宠物档案、健康记录（含病历照片识别出的文字）、活动日志、记忆殿堂日记正文及视频 / 声音标题；上传病历照片时：该照片；在每月成长小结中点「写一段小结」时：宠物名字和当月汇总（各项活动的次数和时长、活跃天数、月初和月末体重，以及疫苗、驱虫和就诊次数） | 生成助手回答；识别病历照片以预填就医记录；撰写每月小结。助手和病历识别仅在您于 App 内同意后使用；每月小结仅在您点按按钮时撰写 |
| **Apple** | App 通过 App Store 分发；本地通知通过 iOS 系统框架运行 | App 分发与设备端通知 |

我们不会与任何其他第三方共享您的数据，也不会将您的数据传输给广告商或数据经纪人。

---

## 5. 数据存储与安全

- 数据传输采用 TLS 加密。
- 密码仅以单向哈希形式存储于 Supabase Auth。
- 照片等媒体存储于 Supabase Storage，并通过行级安全策略（RLS）进行按用户的访问控制。
- 您的登录会话使用 iOS Secure Storage（基于 Keychain）保存在您的设备上。
- 我们不知道您的密码，也无法找回。您可通过"忘记密码"流程重置。

---

## 6. 数据保留与删除

- 在账号存在期间，我们会保留您的数据。
- 您可以随时在 AI 宠物助手页面的对话列表中删除任意对话（及其中的消息）。
- 您可以随时在 App 内删除账号：**我的 → 删除账号**。删除将永久移除：
  - 您的认证账号
  - 您的个人资料以及第 1.1 节描述的所有数据
  - 您上传的所有照片、视频、音频和媒体
  - 您撰写的所有帖子和评论
  - 您发送或接收的所有聊天消息
  - 您的 AI 宠物助手聊天记录与病历照片
  - 所有好友关系、屏蔽记录、访问历史
- 您对其他用户提交的举报会保留以用于审核目的。
- 账号删除**不可恢复**。

---

## 7. 您的权利

根据您所在地区的隐私法律（如欧盟 GDPR、加州 CCPA、中国 PIPL），您可能享有以下权利：
- 访问我们持有的关于您的数据
- 更正不准确的数据
- 删除您的数据
- 数据可携带权
- 反对处理

访问、更正、删除权可以直接在 App 内行使。其他请求，请发送邮件至 bei.chen725@gmail.com。

---

## 8. 儿童隐私

宠物伴侣不面向 13 周岁以下儿童（或您所在地区规定的更高最低年龄）。我们不会有意收集 13 岁以下儿童的个人信息。如果您认为有儿童向我们提供了个人信息，请联系我们，我们会删除该信息。

---

## 9. 跨境数据传输

我们的后端（Supabase）位于韩国。Seedream 图像生成 API 与火山引擎方舟 AI API 由中国境内运营。如果您从其他地区使用宠物伴侣，您的数据会被传输到上述国家进行处理。继续使用本应用即视为您同意此项传输。

---

## 10. 政策变更

如果我们对本政策做出实质性更改，会更新顶部的"生效日期"，并在适当时在 App 内通知您。您在更改后继续使用宠物伴侣即视为接受更新后的政策。

---

## 11. 联系我们

如有任何隐私问题或请求，请发送邮件至 **bei.chen725@gmail.com**。
