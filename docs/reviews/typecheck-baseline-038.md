# 总台历史类型门禁（TASK-038）

更新：2026-10-26，以下为历史失败快照；TASK-039已修复，当前候选vue-tsc为0错误。[修复与验证](TASK-039.md)。保留原诊断供追溯，不表示当前仍有49项错误。

日期：2026-10-24。命令：Web/frontend下npx vue-tsc --noEmit（先构建生成auto-import声明）。dev/e7921af，49项，与TASK-030基线完整诊断一致。此文件记录失败，不是修复或新任务分配；不把首次安装尚未生成auto-import声明的额外错误计入基线。

| 文件（src下） | 行 | 编码 | 诊断摘要 |
| --- | --- | --- | --- |
| presentation/components/DictTag/index.vue | 6 | TS2367 | This comparison appears to be unintentional because the types 'ElTagType' and '"default"' have no overlap. |
| presentation/components/DictTag/index.vue | 6 | TS2367 | This comparison appears to be unintentional because the types 'ElTagType' and '""' have no overlap. |
| presentation/components/FileUpload/index.vue | 96 | TS2345 | Argument of type 'string  /  Record<string, any>' is not assignable to parameter of type 'string  /  number'. |
| presentation/components/Process/processMeddle.vue | 55 | TS2307 | Cannot find module '@/presentation/components/UserSelect' or its corresponding type declarations. |
| presentation/components/Process/processMeddle.vue | 75 | TS2345 | Argument of type '{ id: undefined; createTime: undefined; updateTime: undefined; tenantId: undefined; definitionId: undefined; instanceId: undefined; flowName: undefined; businessId: undefined; nodeCode: undefined; ... 9 more ...; buttonList: undefined[]; }' is not assignable to parameter of type 'FlowTaskVO'. |
| presentation/components/Process/submitVerify.vue | 155 | TS2307 | Cannot find module '@/presentation/components/UserSelect' or its corresponding type declarations. |
| presentation/layout/components/Navbar.vue | 101 | TS2307 | Cannot find module './TopBar' or its corresponding type declarations. |
| presentation/layout/components/Settings/index.vue | 45 | TS2345 | Argument of type '{ class: true; viewBox: string; 'data-icon': string; width: string; height: string; fill: string; 'aria-hidden': "true"; focusable: string; }' is not assignable to parameter of type 'SVGAttributes & ReservedProps & Record<string, unknown>'. |
| presentation/layout/components/Settings/index.vue | 57 | TS2345 | Argument of type '{ class: true; viewBox: string; 'data-icon': string; width: string; height: string; fill: string; 'aria-hidden': "true"; focusable: string; }' is not assignable to parameter of type 'SVGAttributes & ReservedProps & Record<string, unknown>'. |
| presentation/layout/components/Settings/index.vue | 172 | TS2769 | No overload matches this call. |
| presentation/layout/components/Settings/index.vue | 173 | TS2551 | Property 'value' does not exist on type 'string'. Did you mean 'valueOf'? |
| presentation/layout/components/Settings/index.vue | 176 | TS2551 | Property 'value' does not exist on type 'string'. Did you mean 'valueOf'? |
| presentation/layout/components/Settings/index.vue | 179 | TS2551 | Property 'value' does not exist on type 'string'. Did you mean 'valueOf'? |
| presentation/layout/components/Sidebar/Logo.vue | 43 | TS2551 | Property 'isDark' does not exist on type 'Store<"setting", Pick<{ title: Ref<string, string>; theme: Ref<string, string>; sideTheme: Ref<string, string>; showSettings: Ref<boolean, boolean>; tagsView: Ref<boolean, boolean>; ... 8 more ...; setTitle: (value: string) => void; }, "tagsView"  /  ... 11 more ...  /  "dark">, Pick<...>, Pick<...>>'. Did you mean 'dark'? |
| presentation/layout/components/Sidebar/Logo.vue | 54 | TS2551 | Property 'isDark' does not exist on type 'Store<"setting", Pick<{ title: Ref<string, string>; theme: Ref<string, string>; sideTheme: Ref<string, string>; showSettings: Ref<boolean, boolean>; tagsView: Ref<boolean, boolean>; ... 8 more ...; setTitle: (value: string) => void; }, "tagsView"  /  ... 11 more ...  /  "dark">, Pick<...>, Pick<...>>'. Did you mean 'dark'? |
| presentation/layout/components/TagsView/index.vue | 9 | TS2353 | Object literal may only specify known properties, and 'fullPath' does not exist in type 'RouteLocationAsPathGeneric'. |
| presentation/layout/components/TagsView/index.vue | 183 | TS2345 | Argument of type 'RouteLocationNormalizedGeneric' is not assignable to parameter of type 'string  /  RouteLocationAsRelativeGeneric  /  RouteLocationAsPathGeneric'. |
| presentation/views/monitor/logininfor/index.vue | 20 | TS2322 | Type '[DateModelType, DateModelType]' is not assignable to type 'EpPropMergeType<(new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType)  /  ((new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType))[], unknown, unknown>'. |
| presentation/views/monitor/operlog/index.vue | 28 | TS2322 | Type '[DateModelType, DateModelType]' is not assignable to type 'EpPropMergeType<(new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType)  /  ((new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType))[], unknown, unknown>'. |
| presentation/views/register.vue | 140 | TS2769 | No overload matches this call. |
| presentation/views/system/config/index.vue | 20 | TS2322 | Type '[DateModelType, DateModelType]' is not assignable to type 'EpPropMergeType<(new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType)  /  ((new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType))[], unknown, unknown>'. |
| presentation/views/system/dict/index.vue | 24 | TS2322 | Type '[DateModelType, DateModelType]' is not assignable to type 'EpPropMergeType<(new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType)  /  ((new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType))[], unknown, unknown>'. |
| presentation/views/system/oss/index.vue | 18 | TS2322 | Type '[DateModelType, DateModelType]' is not assignable to type 'EpPropMergeType<(new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType)  /  ((new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType))[], unknown, unknown>'. |
| presentation/views/system/role/authUser.vue | 117 | TS2345 | Argument of type 'RouteLocationNormalizedGeneric' is not assignable to parameter of type 'string  /  RouteLocationAsRelativeGeneric  /  RouteLocationAsPathGeneric'. |
| presentation/views/system/role/index.vue | 20 | TS2322 | Type '[DateModelType, DateModelType]' is not assignable to type 'EpPropMergeType<(new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType)  /  ((new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType))[], unknown, unknown>'. |
| presentation/views/system/role/index.vue | 127 | TS2345 | Argument of type 'CheckboxValueType' is not assignable to parameter of type 'boolean'. |
| presentation/views/system/role/index.vue | 168 | TS2345 | Argument of type 'CheckboxValueType' is not assignable to parameter of type 'boolean'. |
| presentation/views/system/user/authRole.vue | 114 | TS2345 | Argument of type 'RouteLocationNormalizedGeneric' is not assignable to parameter of type 'string  /  RouteLocationAsRelativeGeneric  /  RouteLocationAsPathGeneric'. |
| presentation/views/system/user/index.vue | 44 | TS2322 | Type '[DateModelType, DateModelType]' is not assignable to type 'EpPropMergeType<(new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType)  /  ((new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType))[], unknown, unknown>'. |
| presentation/views/tool/gen/editTable.vue | 182 | TS2345 | Argument of type 'RouteLocationNormalizedGeneric' is not assignable to parameter of type 'string  /  RouteLocationAsRelativeGeneric  /  RouteLocationAsPathGeneric'. |
| presentation/views/tool/gen/index.vue | 21 | TS2322 | Type '[DateModelType, DateModelType]' is not assignable to type 'EpPropMergeType<(new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType)  /  ((new (...args: any[]) => string  /  number  /  Date  /  string[]  /  number[]  /  Date[])  /  (() => ModelValueType))[], unknown, unknown>'. |
| presentation/views/workflow/processDefinition/index.vue | 356 | TS2322 | Type 'string  /  string[]' is not assignable to type 'string'. |
| presentation/views/workflow/processDefinition/index.vue | 465 | TS2322 | Type 'boolean' is not assignable to type 'LocationQueryValueRaw  /  LocationQueryValueRaw[]'. |
| presentation/views/workflow/processDefinition/index.vue | 480 | TS2322 | Type 'boolean' is not assignable to type 'LocationQueryValueRaw  /  LocationQueryValueRaw[]'. |
| presentation/views/workflow/processDefinition/index.vue | 496 | TS2322 | Type 'string  /  number' is not assignable to type 'string'. |
| presentation/views/workflow/processDefinition/index.vue | 525 | TS2339 | Property 'autoPass' does not exist on type '{}'. |
| presentation/views/workflow/processInstance/index.vue | 53 | TS2322 | Type '(row: FlowInstanceVO) => Promise<void>' is not assignable to type '(evt: MouseEvent) => any'. |
| presentation/views/workflow/processInstance/index.vue | 58 | TS2322 | Type '(data: string) => Promise<void>' is not assignable to type '(pane: { uid: number; getVnode: () => VNode<RendererNode, RendererElement, { [key: string]: any; }>; slots: Readonly<InternalSlots>; ... 5 more ...; isFocusInsidePane: () => boolean; }, ev: Event) => any'. |
| presentation/views/workflow/processInstance/index.vue | 303 | TS2322 | Type 'CategoryTreeVO[]' is not assignable to type 'CategoryOption[]  /  { id: string; categoryName: string; children?: ...[]; }[]'. |
| presentation/views/workflow/processInstance/index.vue | 367 | TS2339 | Property 'paneName' does not exist on type 'string'. |
| presentation/views/workflow/processInstance/index.vue | 441 | TS2322 | Type '(string  /  number)[]' is not assignable to type 'string[]  /  number[]'. |
| presentation/views/workflow/task/allTaskWaiting.vue | 119 | TS2307 | Cannot find module '@/presentation/components/UserSelect' or its corresponding type declarations. |
| presentation/views/workflow/task/allTaskWaiting.vue | 123 | TS2307 | Cannot find module '@/presentation/components/Process/processMeddle' or its corresponding type declarations. |
| presentation/views/workflow/task/allTaskWaiting.vue | 124 | TS2307 | Cannot find module '@/presentation/components/Process/MessageType' or its corresponding type declarations. |
| presentation/views/workflow/task/allTaskWaiting.vue | 277 | TS2322 | Type '(string  /  number)[]' is not assignable to type 'string[]  /  number[]'. |
| presentation/views/workflow/task/taskFinish.vue | 96 | TS2307 | Cannot find module '@/presentation/components/UserSelect' or its corresponding type declarations. |
| presentation/views/workflow/task/taskFinish.vue | 180 | TS2322 | Type '(string  /  number)[]' is not assignable to type 'string[]  /  number[]'. |
| presentation/views/workflow/task/taskWaiting.vue | 91 | TS2307 | Cannot find module '@/presentation/components/UserSelect' or its corresponding type declarations. |
| presentation/views/workflow/task/taskWaiting.vue | 182 | TS2322 | Type '(string  /  number)[]' is not assignable to type 'string[]  /  number[]'. |

全项目门禁未通过；修复需保持真实组件行为，不移除类型检查、不用空实现掩盖缺失组件。新一轮A/B功能分配保持待定。
