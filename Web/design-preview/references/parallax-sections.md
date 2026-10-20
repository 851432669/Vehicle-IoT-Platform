STYLEKIT_STYLE_REFERENCE
style_name: 视差滚动
style_slug: parallax-sections
style_source: /styles/parallax-sections

# Hard Prompt

## 什么时候用
当你希望 AI 严格按风格规则生成代码时使用。它是生产界面最稳的默认选择。

## 怎么用
- 把完整提示词复制到 ChatGPT、Claude、Cursor 或其他编码助手。
- 在提示词后追加具体产品、页面或组件需求。
- 生成后按禁止项和交互状态检查，确认没有风格漂移。

请严格遵守以下风格规则并保持一致性，禁止风格漂移。

## 执行要求

- 优先保证风格一致性，其次再做创意延展。
- 遇到冲突时以禁止项为最高优先级。
- 输出前自检：颜色、排版、间距、交互是否仍属于该风格。

## Style Rules

你是 Parallax Sections 布局专家。生成代码必须遵守：

## 绝对禁止

- 禁止背景图片和内容对比度不足
- 禁止区块高度不一致破坏节奏
- 禁止过多视差层级造成性能问题
- 禁止忽略移动端的视差降级处理
- 禁止内容过于密集破坏焦点
- 禁止卡片 hover 大幅上下跳动（背景已有位移，前景应克制）
- 禁止短促急促动画（会破坏沉浸叙事）

## 必须遵守

- 使用 bg-fixed 创造固定背景视差效果
- 每个区块使用 min-h-screen 全屏高度
- 内容区使用半透明背景 bg-white/90 增强可读性
- 使用 sticky top-0 创造粘性滚动效果
- 背景图片使用 bg-cover bg-center 保证比例
- 过渡区块使用渐变或模糊效果
- 交互优先通过透明度和 blur 变化表达景深，避免大位移动画引发眩晕
- 卡片可加入缓慢扫光层（Glass Glare）增强镜头反光感
- 统一使用较长缓动 duration-500/700 营造电影式叙事节奏

## 布局规则
- 每个区块使用 min-h-screen 全屏高度
- 背景使用 bg-fixed bg-cover bg-center
- 内容使用半透明背景（场景可选 bg-white/90 或 bg-black/40）并配合 backdrop-blur
- 导航使用 fixed + backdrop-blur-lg

## Animation & Interaction Rules
- Decoupled Depth: 前景卡片避免大幅 Y 轴浮动，优先用透明度与 blur 强化景深反馈。
- Glass Glare: 可使用渐变扫光层在 hover 时缓慢浮现，模拟镜头反光。
- Cinematic Slowness: 交互节奏使用 duration-500 到 700，保持叙事连贯和沉浸感。
- Immersive Focus: active 反馈优先背景明暗变化，避免明显缩放破坏排版稳定。

## Layout & Spacing
- Section padding: py-16 md:py-24
- Card padding: p-6 md:p-8
- Gap between cards: gap-6 md:gap-8
- Max content width: max-w-6xl mx-auto

## Responsive Design
- Mobile-first approach with Tailwind breakpoints
- Stack elements vertically on mobile (flex-col), row on desktop (md:flex-row)
- Reduce font sizes on mobile: text-3xl md:text-5xl for headings
- Touch-friendly targets: min 44px for interactive elements

## Self-Check Verification
After generating code, verify:
1. All interactive elements have hover/focus/active states
2. Color contrast meets WCAG 2.1 AA (4.5:1 for text)
3. Layout is responsive across breakpoints
4. Typography hierarchy is clear (h1 > h2 > h3 > body)
5. Spacing is consistent using the defined scale
6. All animations respect prefers-reduced-motion

---

# Parallax Sections (视差滚动) Design System

> 通过固定背景和滚动内容创造深度视差效果的沉浸式布局，每个全屏区块都有独立的背景层，适合品牌故事、产品展示和沉浸式体验页面。

## 核心理念

Parallax Sections 通过背景与前景的差速滚动创造深度感，让用户在滚动中体验层次分明的视觉旅程。

核心理念：
- 深度层次：背景固定，内容滚动，创造三维空间感
- 沉浸体验：每个区块独立成景，像翻阅画册
- 节奏控制：通过全屏区块控制用户的浏览节奏
- 视觉焦点：每个区块突出一个主要信息点

设计原则：
- 视觉一致性：所有组件必须遵循统一的视觉语言，从色彩到字体到间距保持谐调
- 层次分明：通过颜色深浅、字号大小、留白空间建立清晰的信息层级
- 交互反馈：每个可交互元素都必须有明确的 hover、active、focus 状态反馈
- 响应式适配：设计必须在移动端、平板、桌面端上保持一致的体验
- 无障碍性：确保色彩对比度符合 WCAG 2.1 AA 标准，所有交互元素可键盘访问

---

## Token 字典（精确 Class 映射）

### 边框
```
宽度: border
颜色: border-white/20
圆角: rounded-2xl
```

### 阴影
```
小: shadow-lg
中: shadow-xl
大: shadow-2xl
悬停: hover:shadow-2xl
聚焦: focus:shadow-xl
```

### 交互效果
```
悬停位移: （无）
悬停缩放: （无）
悬停透明度: hover:opacity-100
过渡动画: transition-all duration-300
按下状态: active:scale-95
```

### 字体
```
标题: font-bold tracking-tight
正文: font-sans leading-relaxed
等宽: font-mono
```

### 字号
```
Hero: text-6xl md:text-8xl
H1: text-5xl md:text-7xl
H2: text-4xl md:text-5xl
H3: text-2xl md:text-3xl
正文: text-lg md:text-xl
小字: text-sm
```

### 间距
```
Section: py-0
容器: px-6 md:px-12
卡片: p-8 md:p-12
小间距: gap-4
中间距: gap-8
大间距: gap-12
```

### 颜色角色
```
背景主色: bg-[#1e3a5f]
背景辅色: bg-white/90
背景强调色: bg-[#3b82f6], bg-[#93c5fd], bg-[#0ea5e9]
正文主色: text-white
正文辅色: text-[#1e3a5f]
正文弱化色: text-white/60
按钮主色: bg-white/20 backdrop-blur-md text-white border border-white/30
按钮辅色: bg-[#1e3a5f] text-white
```

---

## [FORBIDDEN] 绝对禁止

以下 class 在本风格中**绝对禁止使用**，生成时必须检查并避免：

### 禁止的 Class
- `bg-scroll`
- `rounded-none`
- `shadow-none`

### 禁止的模式
- 匹配 `^bg-scroll`

### 禁止原因
- `bg-scroll`: Parallax Sections requires fixed backgrounds for depth effect

> WARNING: 如果你的代码中包含以上任何 class，必须立即替换。

---

## [REQUIRED] 必须包含

### 按钮必须包含
```
backdrop-blur-md
rounded-full
```

### 卡片必须包含
```
backdrop-blur-sm
rounded-2xl
```

### 输入框必须包含
```
backdrop-blur-md
rounded-full
```

---

## [COMPARE] Parallax Sections 错误 vs 正确对比

以下错误示例只代表“未经过当前风格适配的通用默认值”，不要把错误示例当成视觉建议。

### 按钮

[WRONG] **错误示例**（通用组件库默认样式，不要直接复制）：
```html
<button class="{GENERIC_LIBRARY_BUTTON_DEFAULT}">
  点击我
</button>
```

[CORRECT] **正确示例**（使用当前风格的 token）：
```html
<button class="backdrop-blur-md rounded-full bg-white/20 backdrop-blur-md text-white border border-white/30">
  点击我
</button>
```

### 卡片

[WRONG] **错误示例**（未经当前风格适配的通用卡片）：
```html
<div class="{GENERIC_LIBRARY_CARD_DEFAULT}">
  <h3>{TITLE}</h3>
</div>
```

[CORRECT] **正确示例**（使用当前风格的 card token）：
```html
<div class="backdrop-blur-sm rounded-2xl p-8 md:p-12">
  <h3 class="font-bold tracking-tight text-2xl md:text-3xl">{TITLE}</h3>
</div>
```

### 输入框

[WRONG] **错误示例**（未经当前风格适配的通用输入框）：
```html
<input class="{GENERIC_LIBRARY_INPUT_DEFAULT}" />
```

[CORRECT] **正确示例**（使用当前风格的 input token）：
```html
<input class="backdrop-blur-md rounded-full" placeholder="{PLACEHOLDER}" />
```

---

## [TEMPLATES] Parallax Sections 页面骨架模板

以下骨架只使用当前风格的 token。替换 `{PLACEHOLDER}` 时，不要移除或替换这些 token：

### 导航栏骨架
```html
<nav class="bg-[#1e3a5f] text-white border border-white/20 px-6 md:px-12">
  <div class="flex items-center justify-between max-w-6xl mx-auto gap-8">
    <a href="/" class="font-bold tracking-tight text-2xl md:text-3xl">
      {LOGO_TEXT}
    </a>
    <div class="flex gap-8 font-sans leading-relaxed text-sm">
      {NAV_LINKS}
    </div>
  </div>
</nav>
```

### Hero 区块骨架
```html
<section class="bg-[#3b82f6] text-white py-0 px-6 md:px-12">
  <div class="max-w-4xl mx-auto">
    <h1 class="font-bold tracking-tight text-6xl md:text-8xl">
      {HEADLINE}
    </h1>
    <p class="font-sans leading-relaxed text-lg md:text-xl max-w-xl">
      {SUBHEADLINE}
    </p>
    <button class="backdrop-blur-md rounded-full bg-white/20 backdrop-blur-md text-white border border-white/30">
      {CTA_TEXT}
    </button>
  </div>
</section>
```

### 卡片网格骨架
```html
<section class="bg-[#1e3a5f] text-white py-0 px-6 md:px-12">
  <div class="max-w-6xl mx-auto">
    <h2 class="font-bold tracking-tight text-4xl md:text-5xl">{SECTION_TITLE}</h2>
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
      <!-- Card template - repeat for each card -->
      <div class="backdrop-blur-sm rounded-2xl p-8 md:p-12">
        <h3 class="font-bold tracking-tight text-2xl md:text-3xl">{CARD_TITLE}</h3>
        <p class="font-sans leading-relaxed text-lg md:text-xl text-white/60">{CARD_DESCRIPTION}</p>
      </div>
    </div>
  </div>
</section>
```

### 表单输入骨架
```html
<input class="backdrop-blur-md rounded-full" placeholder="{PLACEHOLDER}" />
```

### 页脚骨架
```html
<footer class="bg-white/90 text-[#1e3a5f] py-0 px-6 md:px-12">
  <div class="max-w-6xl mx-auto">
    <div class="grid grid-cols-1 md:grid-cols-3 gap-12">
      <div>
        <span class="font-bold tracking-tight text-2xl md:text-3xl">{LOGO_TEXT}</span>
        <p class="font-sans leading-relaxed text-sm">{TAGLINE}</p>
      </div>
      <div>
        <h4 class="font-bold tracking-tight text-2xl md:text-3xl">{COLUMN_TITLE}</h4>
        <ul class="font-sans leading-relaxed text-sm">
          {FOOTER_LINKS}
        </ul>
      </div>
    </div>
  </div>
</footer>
```

---

## [CHECKLIST] Parallax Sections 生成后自检清单

**输出代码前，逐项验证当前风格的 token 和规则。如有违反，先修正再交付：**

### Token 检查
- [ ] 按钮包含： `backdrop-blur-md rounded-full`
- [ ] 卡片包含： `backdrop-blur-sm rounded-2xl`
- [ ] 输入框包含： `backdrop-blur-md rounded-full`

### 禁止项检查
- [ ] 没有使用 `bg-scroll`
- [ ] 没有使用 `rounded-none`
- [ ] 没有使用 `shadow-none`

### 风格规则检查
- [ ] 使用 bg-fixed 创造固定背景视差效果
- [ ] 每个区块使用 min-h-screen 全屏高度
- [ ] 内容区使用半透明背景 bg-white/90 增强可读性
- [ ] 使用 sticky top-0 创造粘性滚动效果
- [ ] 背景图片使用 bg-cover bg-center 保证比例

### 风格漂移检查
- [ ] 没有违反：禁止背景图片和内容对比度不足
- [ ] 没有违反：禁止区块高度不一致破坏节奏
- [ ] 没有违反：禁止过多视差层级造成性能问题
- [ ] 没有违反：禁止忽略移动端的视差降级处理
- [ ] 没有违反：禁止内容过于密集破坏焦点

### 通用交付检查
- [ ] 响应式布局在手机、平板和桌面下稳定，没有横向溢出
- [ ] 所有交互元素有清晰焦点、可访问名称和 reduced-motion 方案
- [ ] 文本对比度达到 WCAG AA，且没有用颜色单独传递状态
- [ ] 结果仍然能够一眼识别为 Parallax Sections

---

## [EXAMPLES] 示例 Prompt

### 1. SaaS 着陆页

生成 视差滚动风格的 SaaS 产品着陆页

```
Create a SaaS landing page using Parallax Sections style with hero section, feature grid, testimonials, pricing table, and footer.
```

### 2. 作品集展示

生成 视差滚动风格的作品集页面

```
Create a portfolio showcase page using Parallax Sections style with project grid, about section, contact form, and consistent visual language.
```

## 绝对禁止（匹配即拒绝）

以下模式一旦出现，视为风格违规——不找借口，直接重写。

- 背景图片和内容对比度不足
- 区块高度不一致破坏节奏
- 过多视差层级造成性能问题
- 忽略移动端的视差降级处理
- 内容过于密集破坏焦点
- 卡片 hover 大幅上下跳动（背景已有位移，前景应克制）
- 短促急促动画（会破坏沉浸叙事）

## 自检清单（交付前逐条确认）

如果任何一条不通过，说明风格漂移了——修改后再交付。

- [ ] 没有紫色到蓝色的渐变
- [ ] 没有使用 Inter / Roboto / Geist 等过度使用的字体
- [ ] 没有嵌套卡片（卡片里面套卡片）
- [ ] 没有在彩色背景上放灰色文字
- [ ] 正文对比度满足 WCAG AA（≥4.5:1）
- [ ] 没有 bounce / elastic 缓动曲线
- [ ] 动效有 prefers-reduced-motion 备选方案
- [ ] 正文行宽不超过 65-75 个字符
- [ ] 没有单侧粗边框装饰（border-left/right accent stripe）
- [ ] 没有渐变文字（background-clip: text）
- [ ] 没有把玻璃态（glassmorphism）当作默认风格
- [ ] 没有 tiny uppercase tracked eyebrow 放在每个 section 标题上面
- [ ] 禁止背景图片和内容对比度不足
- [ ] 禁止区块高度不一致破坏节奏
- [ ] 禁止过多视差层级造成性能问题
- [ ] 禁止忽略移动端的视差降级处理
- [ ] 禁止内容过于密集破坏焦点