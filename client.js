/**
 * Client half of the file-filling workbench.
 *
 * A full-page main-column panel reached from one icon in the global left rail.
 * It manages profiles, templates, filling tasks, generated file versions, and
 * in-page review marks, and renders entirely with host theme tokens.
 */
window.__ModuleLoader__.load({
  id: '@nashihang777/dsh-file-filling',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useRef, useCallback } = React

    const NS = 'fileFilling'
    const PANEL_ID = 'file-filling'
    const API = '/dsh-file-filling/api'

    const zh = {
      'app.title': '文件填写工作台',
      'app.subtitle': '本地优先的填写任务 · 档案 · 模板 · 批改沉淀',
      'app.crashed': '这个页面出错了',
      'app.crashedBody': '页面在渲染时遇到错误，你的数据仍保存在本地。可以点“重试”回到工作台，或刷新页面。',
      'app.reload': '刷新页面',
      'tutorial.open': '新手教程',
      'tutorial.openHint': '跟着高亮一步步走一遍',
      'tutorial.title': '新手教程',
      'tutorial.subtitle': '跟着高亮走一遍，约 2 分钟。',
      'tutorial.exit': '退出引导',
      'tutorial.prev': '上一步',
      'tutorial.next': '下一步',
      'tutorial.done': '开始使用',
      'tutorial.artLabel': '示意图',
      'tutorial.artProfile': '档案',
      'tutorial.artTemplate': '模板',
      'tutorial.artMaterials': '材料',
      'tutorial.artOutput': '成稿',
      'tutorial.artConstraints': '约束',
      'tutorial.artTaskName': '任务名称',
      'tutorial.artCategory': '类别',
      'tutorial.artProfilePick': '选择档案',
      'tutorial.artAi': 'AI',
      'tutorial.artGenerate': '生成',
      'tutorial.artLatest': '最新',
      'tutorial.artFork': '分叉',
      'tutorial.artMark': '批改',
      'tutorial.artPlaceholder': '占位符',
      'tutorial.goProfiles': '去档案页',
      'tutorial.goTasks': '去填写页',
      'tutorial.goSkills': '去技能页',
      'tutorial.goRecognize': '去识别页',
      'tutorial.goManager': '去任务管理',
      'tutorial.goSettings': '去设置页',
      'tutorial.s1.title': '一张图看懂它',
      'tutorial.s1.line': '档案 + 模板 + 材料 → 智能体在原地写出成稿。',
      'tutorial.s1.hint': '下面按这个顺序，一处一处指给你看。',
      'tutorial.s2.title': '先建一个档案',
      'tutorial.s2.line': '告诉它「谁在填表」：角色、单位、风格、约束。',
      'tutorial.s2.hint': '高亮的就是「新建档案」；也能直接导入 JSON。',
      'tutorial.s3.title': '再建一个填写任务',
      'tutorial.s3.line': '一个任务 = 一份要交的文件，在这里选类别和档案。',
      'tutorial.s3.hint': '同一份表每期都填？建一次就够，之后只换数据。',
      'tutorial.s4.title': '指定模板',
      'tutorial.s4.line': '就是单位下发的那份表；点「浏览」选完立刻生效。',
      'tutorial.s4.hint': '没有占位符也能填，只改空白处，不重写整份文档。',
      'tutorial.s5.title': '加填写要求',
      'tutorial.s5.line': '口径、字数、格式这类硬规则放这里，加完点「解析」。',
      'tutorial.s5.hint': '',
      'tutorial.s6.title': '加参考信息',
      'tutorial.s6.line': '上期成稿、数据表放这里；数字优先用它，没有就写待补充。',
      'tutorial.s6.hint': '',
      'tutorial.s7.title': '写下意向与原则',
      'tutorial.s7.line': '你自己的话最管用：这次怎么写、什么绝对不能改。',
      'tutorial.s7.hint': '例：按上期语气，不新增章节。',
      'tutorial.s8.title': '生成',
      'tutorial.s8.line': '点这里出成稿，同时给出 DOCX、DOC、PDF。',
      'tutorial.s8.hint': '不满意就改材料再生成，旧版本不会消失。',
      'tutorial.s9.title': '右边是渲染栏',
      'tutorial.s9.line': '不用下载就能看当前版本；中间的分隔条可以拖宽。',
      'tutorial.s9.hint': '在这里选中文字就能打批改标记。',
      'tutorial.s10.title': '上面是版本时间轴',
      'tutorial.s10.line': '一格一个版本，带时间；点旧版本只是看，后面的不会消失。',
      'tutorial.s10.hint': '在旧版本上再生成会分叉，点分叉点可对比两条分支的材料再切换。',
      'tutorial.s11.title': '批改会变成技能',
      'tutorial.s11.line': '标记攒够了就沉淀成该类别的填写规范，下次自动生效。',
      'tutorial.s11.hint': '同样的错不该犯第二次。',
      'tutorial.s12.title': '只有扫描件？',
      'tutorial.s12.line': '模板识别把图片、扫描件、乱码文档重建为可填写的模板。',
      'tutorial.s12.hint': '图片在本地 OCR，不上传。',
      'tutorial.s13.title': '任务多了去哪找',
      'tutorial.s13.line': '任务管理是一张可搜索、可筛选的表，支持批量归档与删除。',
      'tutorial.s13.hint': '归档只是收起来，删除也不动磁盘上的成稿。',
      'tutorial.s14.title': '最后看一眼设置',
      'tutorial.s14.line': '这里显示模型路由与数据流向：哪些只在本地，哪些会发给模型。',
      'tutorial.s14.hint': '想彻底不出本机，就换成本机模型。',
      'app.localStore': '档案与历史本地保存',
      'app.modelNotice': '调用模型时会发送数据',
      'app.modelNoticeHint': '点击查看数据流向与本地模型建议',
      'privacy.title': '数据流向',
      'privacy.intro': '这个插件自己不收集、不上传数据；但填写与解析都由智能体调用模型 API 完成，调用期间相关内容会发送给 DSH 中配置的模型供应商。',
      'privacy.stays': '只保存在本机',
      'privacy.stays1': '档案（Profile）、类别与 Skill 及其历史版本。',
      'privacy.stays2': '任务、模板与材料文件的路径、解析结果、版本元数据、批改标记与变更历史。',
      'privacy.stays3': '生成的文件；你的模板与材料原文件始终留在你指定的位置，插件不复制。',
      'privacy.leaves': '调用模型时会发送给供应商',
      'privacy.leaves1': '解析时：该要求/参考文件的文本内容，以及任务名称与类别。',
      'privacy.leaves2': '生成时：Profile 字段、模板的结构与文本、已解析的材料、你的意向与原则、上一版正文与批改标记。',
      'privacy.leaves3': '沉淀 Skill 时：该类别的 Skill 正文与该版本的批改标记。',
      'privacy.leavesNote': '发送对象是你在 DSH 中选择的模型路由；供应商是否留存、是否用于训练由其条款决定，插件无法控制。',
      'privacy.localModelTitle': '想真正做到数据不出本机',
      'privacy.localModel': '请在 DSH 中把模型换成在这台机器上运行的服务，例如在本机启动一个 OpenAI 兼容的推理服务并在 DSH 中配置为 provider。这样智能体调用模型时也不会离开本机。',
      'privacy.openSettings': '前往设置查看模型路由',
      'privacy.gotIt': '知道了',
      'app.local': '本地数据库',
      'app.refresh': '刷新',
      'app.loading': '正在读取本地工作台…',
      'app.loadError': '无法读取本地工作台',
      'app.loadErrorBody': '请确认插件已启用，然后刷新页面重试。',
      'app.retry': '重试',
      'app.saved': '已保存',
      'app.failed': '操作失败',
      'app.copy': '复制',
      'app.copied': '已复制',
      'app.version': '版本',
      'app.current': '当前',
      'app.none': '暂无',
      'app.optional': '可选',
      'app.required': '必填',
      'app.confirm': '确认',
      'app.cancel': '取消',
      'app.close': '关闭',
      'app.delete': '删除',
      'app.edit': '编辑',
      'app.save': '保存',
      'app.add': '添加',
      'app.upload': '上传文件',
      'app.browse': '选择文件',
      'app.path': '本机路径',
      'app.download': '下载',
      'app.preview': '预览',
      'app.back': '返回',
      'app.category': '类别',
      'app.profile': '档案',
      'app.task': '任务',
      'app.template': '模板',
      'app.skill': '技能',
      'app.settings': '设置',
      'app.bytes': '字节',
      'app.unknown': '未知',
      'tab.tasks': '填写任务',
      'tab.templates': '模板库',
      'tab.profiles': '档案',
      'tab.skills': '技能与类别',
      'tab.settings': '设置',
      'manager.selectAll': '全选',
      'manager.selectOne': '选择任务「{name}」',
      'manager.selectHint': '勾选左侧方框可批量处理',
      'manager.selectedN': '已选 {n} 个',
      'manager.archive': '归档',
      'manager.unarchive': '取消归档',
      'manager.deleteSelected': '删除所选',
      'manager.deleteNTitle': '删除 {n} 个任务',
      'manager.deleteBatchHint': '删除后任务与版本历史会从数据库移除，已生成的文件仍保留在本地磁盘。',
      'manager.deleteBatchConfirm': '确认删除',
      'manager.deletedN': '已删除 {n} 个任务',
      'manager.archivedN': '已归档 {n} 个任务',
      'manager.unarchivedN': '已取消归档 {n} 个任务',
      'manager.partial': '已处理 {n} 个，{failed} 个失败',
      'manager.showArchived': '显示已归档（{n}）',
      'manager.archivedTag': '已归档',
      'manager.archivedHidden': '还有 {n} 个已归档的任务，勾选上面的「显示已归档」即可看到。',
      'manager.title': '任务管理',
      'manager.hint': '点任意一行即可进入该任务继续填写；删除任务不会删除已经生成的文件。',
      'manager.search': '搜索任务、类别或档案',
      'manager.allCategories': '全部类别',
      'manager.sortUpdated': '按更新时间',
      'manager.sortVersions': '按版本数',
      'manager.sortMarks': '按待批改数',
      'manager.sortName': '按名称',
      'manager.colName': '任务',
      'manager.colCategory': '类别',
      'manager.colProfile': '档案',
      'manager.colVersions': '版本',
      'manager.colMarks': '待批改',
      'manager.colStatus': '状态',
      'manager.colUpdated': '更新时间',
      'manager.open': '进入',
      'manager.continue': '继续',
      'manager.generated': '已有版本',
      'manager.draft': '待填写',
      'manager.running': '生成中',
      'manager.noVersion': '还没有版本',
      'manager.noMatch': '没有匹配的任务',
      'manager.emptyBody': '创建任务后，这里会列出所有任务，方便你回头继续或清理。',
      'manager.deleteTitle': '删除任务',
      'manager.deleteBody': '删除任务「{name}」？任务与版本历史会从数据库移除，已生成的文件仍保留在本地磁盘。',
      'manager.deleted': '任务已删除',
      'tasks.title': '填写任务',
      'tasks.subtitle': '从任务开始：选档案、加模板与要求、生成、批改、迭代',
      'tasks.create': '新建填写任务',
      'tasks.emptyTitle': '还没有填写任务',
      'tasks.emptyBody': '创建第一个任务：选择 Profile 确定你的角色与背景，再加入模板和填写要求。',
      'tasks.noneSelected': '从左侧选择一个填写任务',
      'tasks.currentVersion': '当前 v{n}',
      'tasks.versions': '{n} 个版本',
      'tasks.marks': '{n} 条批改',
      'tasks.lastFailed': '上次生成失败',
      'tasks.searchPlaceholder': '搜索任务名称、类别或档案',
      'tasks.noMatch': '没有匹配的任务',
      'tasks.deleteConfirm': '删除任务后，已生成的文件仍保留在本地，但任务与版本历史会从数据库移除。确认删除？',
      'tasks.count': '{n} 个任务',
      'create.title': '新建填写任务',
      'create.name': '任务名称',
      'create.namePlaceholder': '例如：2026 年 11 月部门工作月报',
      'create.category': '任务类别',
      'create.profile': '填写人档案（Profile）',
      'create.profileHint': '档案决定填写背景与角色定位，只保存在本地数据库。',
      'create.noProfile': '还没有档案',
      'create.noProfileBody': '先创建一个 Profile，再创建任务。',
      'create.createProfile': '新建档案',
      'create.submit': '创建任务',
      'create.nameRequired': '请填写任务名称',
      'create.profileRequired': '请选择填写人档案',
      'detail.addFile': '选择文件',
      'detail.pasteContent': '粘贴内容',
      'detail.noPath': '（还没有指定文件位置）',
      'detail.inputMissing': '文件已移动或删除',
      'detail.confirmTemplate': '使用这个模板',
      'templates.notStored': '模板不导入、不复制：插件只在生成时读取你指定的文件位置。',
      'tab.manager': '任务管理',
      'branch.noRequirement': '这条分支没有填写要求',
      'branch.noReference': '这条分支没有参考信息',
      'branch.noIntent': '这条分支没有写意向与原则',
      'branch.viewThis': '查看这条分支',
      'branch.switchTo': '切到这条分支',
      'tab.recognize': '模板识别',
      'pane.title': '文件渲染',
      'pane.empty': '还没有可渲染的文件',
      'pane.emptyBody': '在左侧指定模板后，这里会实时显示智能体正在编辑的文件。',
      'pane.noTemplateYet': '还没有模板',
      'pane.noHistory': '还没有版本',
      'pane.timeline': '版本时间轴',
      'pane.nodes': '个版本',
      'xlsx.sheets': '工作表',
      'xlsx.sheetOf': '工作表 {index}/{total} · {name}',
      'pane.branch': '分支',
      'pane.branches': '分支',
      'pane.branchTitle': '这个分叉点的分支',
      'pane.branchHint': '选择一个分支后，时间轴只显示该分支',
      'pane.latest': '最新',
      'pane.viewing': '查看中',
      'pane.currentBranch': '当前',
      'pane.resize': '拖动调整渲染分栏宽度',
      'recognize.title': '模板识别',
      'recognize.subtitle': '把图片、扫描件或乱码文档交给智能体，重建出一个可用的 Word 模板',
      'recognize.add': '选择文件',
      'recognize.empty': '还没有识别任务',
      'recognize.emptyBody': '选择一张模板照片或扫描件，智能体识别后生成初始模板。',
      'recognize.pick': '选择一个识别任务',
      'recognize.pickBody': '识别结果会在右侧渲染分栏里显示。',
      'recognize.run': '开始识别',
      'recognize.running': '识别中…',
      'recognize.started': '已开始识别',
      'recognize.done': '识别完成',
      'recognize.failed': '识别失败',
      'recognize.attempts': '次结果',
      'recognize.noAttempt': '还没有识别结果',
      'recognize.created': '已加入识别任务',
      'recognize.hint': '插件只读取你指定的文件；生成的模板保存在本地，你可以用其他软件继续修改，再在填写任务里指定它。',
      'recognize.copyName': '复制文件名',      'picker.recognizeTitle': '选择要识别的文件',
      'picker.templateTitle': '选择模板文件',
      'picker.inputTitle': '选择要求或参考文件',
      'picker.home': '主目录',
      'picker.up': '上一级',
      'picker.refresh': '刷新',
      'picker.empty': '这个目录里没有可用文件',
      'picker.pickFileFirst': '请先选择一个文件',
      'picker.loading': '正在读取目录…',
      'picker.manual': '或直接填写绝对路径',
      'picker.manualPlaceholder': 'C:\\资料\\月度模板.docx',
      'picker.inspect': '检查',
      'picker.confirm': '使用这个文件',
      'picker.confirmTemplate': '使用这个模板',
      'picker.reading': '正在读取所选文件…',
      'picker.onlyRead': '插件只读取这个文件，不会复制或保存到工作台目录。',
      'picker.placeholders': '占位符',
      'picker.noPlaceholders': '没有检测到 {{字段}} 形式的占位符',
      'picker.preview': '内容预览',
      'picker.kindDocx': 'Word 模板',
      'picker.kindXlsx': 'Excel 模板',
      'detail.step1': '选择 Profile',
      'detail.subtabPrepare': '材料与生成',
      'detail.subtabReview': '版本与批改',      'detail.step1Desc': '确定填写背景、角色定位和写作风格',
      'detail.step2': '模板、要求与参考信息',
      'detail.step2Desc': '主模板决定版式；填写要求与参考文件由智能体解析成要点',
      'detail.step3': '意向与原则',
      'detail.step3Desc': '写下目标、原则和补充说明；参考材料在上一栏上传或粘贴',
      'detail.step4': '生成文件',
      'detail.step4Desc': '填写智能体按类别 Skill 填写，生成 DOCX、DOC、PDF',
      'detail.changeProfile': '更换档案',
      'detail.manageProfiles': '管理档案',
      'detail.templates': '模板',
      'detail.primary': '主模板',
      'detail.setPrimary': '设为主模板',
      'detail.removeTemplate': '移除模板',
      'detail.addTemplate': '添加模板',
      'detail.fromLibrary': '从模板库选择',
      'detail.uploadTemplate': '上传模板',
      'detail.requirements': '填写要求',
      'detail.addRequirement': '上传要求',
      'detail.pasteRequirement': '粘贴要求',
      'detail.references': '参考信息',
      'detail.addReference': '上传参考',
      'detail.pasteReference': '粘贴内容',
      'detail.intent': '意向与原则',
      'detail.intentPlaceholder': '例如：语气正式、只使用 2026 年数据、不超过 3 页、重点写进度和风险…',
      'detail.principles': '原则（可选）',
      'detail.notes': '补充说明（可选）',
      'detail.saveIntent': '保存意向',
      'detail.intentSaved': '意向已保存',
      'detail.intentDirty': '有未保存的修改',
      'detail.noProfileTitle': '还没有选择档案',
      'detail.noProfileBody': '选择档案后才能生成文件。',
      'detail.noTemplate': '还没有模板',
      'detail.noTemplateBody': '上传 Word/Excel 模板，或从模板库选择。没有模板也可以生成标准文档。',
      'detail.noRequirement': '还没有填写要求',
      'detail.noRequirementBody': '可以上传要求文件，也可以直接粘贴要点。',
      'detail.noReference': '还没有参考信息',
      'detail.noReferenceBody': '上传统计表、往期材料等参考文件，或粘贴关键内容。',
      'detail.parse': '解析',
      'detail.parsing': '解析中…',
      'detail.parseAll': '解析全部',
      'detail.parsed': '已解析',
      'detail.localParsed': '本地提取',
      'detail.parseFailed': '解析失败',
      'detail.raw': '未解析',
      'detail.viewParsed': '查看解析',
      'detail.remove': '移除',
      'detail.openFile': '下载原文件',
      'detail.warning': '提取提示',
      'detail.manual': '粘贴',
      'detail.savedProfile': '档案已更新，新版本将使用新的背景',
      'gen.formats': '输出格式',
      'gen.docx': 'DOCX（默认）',
      'gen.doc': 'DOC',
      'gen.pdf': 'PDF',
      'gen.xlsx': 'XLSX',
      'gen.button': '生成新版本',
      'gen.generating': '正在生成…',
      'gen.cancel': '取消生成',
      'gen.stage': '阶段',
      'gen.ready': '上一次生成完成',
      'gen.failed': '上一次生成失败',
      'gen.cancelled': '上一次生成已取消',
      'gen.hint': '生成会调用你在 DSH 中配置的模型；Profile 与材料只保存在本地数据库。',
      'gen.openDir': '打开工作目录',
      'gen.openDirHint': '在文件管理器中打开这个任务的目录：里面有工作副本 work/ 与全部历史版本 history/',
      'gen.openDirFailed': '无法打开目录',
      'gen.needProfile': '先选择档案',
      'gen.done': '已生成 v{n}',
      'gen.warnings': '生成提示',
      'gen.retry': '重试转换',
      'gen.retried': '转换已重试',
      'gen.failedDetail': '失败原因',
      'ver.title': '版本历史',
      'ver.subtitle': '旧版本和文件永久保留，可随时回看与批改',
      'ver.current': '当前版本',
      'ver.history': '历史版本',
      'ver.view': '查看',
      'ver.backToCurrent': '返回当前版本',
      'ver.readonly': '历史版本只读；批改标记只属于被批改的版本',
      'ver.summary': '版本说明',
      'ver.changes': '修改点',
      'ver.notes': '待补充',
      'ver.model': '模型',
      'ver.marks': '{n} 条批改',
      'ver.empty': '还没有版本',
      'ver.emptyBody': '完成前面的材料后点击「生成新版本」。',
      'ver.download': '下载',
      'ver.pdfPreview': 'PDF 预览',
      'ver.files': '文件',
      'ver.warning': '提示',
      'ver.noneMissing': '没有缺失格式',
      'review.title': '批改',
      'review.desc': '在预览中选中文字，标记问题类型；标记会沉淀为这类任务的 Skill 经验。',
      'review.selectHint': '选中文字后即可标记',
      'review.markTitle': '标记问题',
      'review.category': '问题类型',
      'review.note': '说明（可选）',
      'review.notePlaceholder': '例如：这里的数字应为 128 万元，不是 128 元',
      'review.saveMark': '保存标记',
      'review.marks': '批改标记',
      'review.noMarks': '还没有标记',
      'review.noMarksBody': '在左侧预览中选中一段文字，选择「信息错误」「需要改进」等类型。',
      'review.markAdded': '已添加标记',
      'review.deleteMark': '删除标记',
      'review.deleteConfirm': '删除这条批改标记？',
      'review.absorbed': '已沉淀',
      'review.open': '待沉淀',
      'review.locate': '定位',
      'review.improveSkill': '沉淀为 Skill',
      'review.improving': '智能体正在归纳…',
      'review.proposalTitle': 'Skill 改进建议',
      'review.proposalDesc': '智能体会把标记归纳为可复用规则；确认后会写入该类别的 Skill 新版本。',
      'review.proposalSummary': '归纳说明',
      'review.proposalContent': 'Skill 内容（可编辑）',
      'review.apply': '应用为 Skill 新版本',
      'review.applyHint': '旧版本 Skill 会保留，可随时回溯。',
      'review.applied': '已更新 Skill 到 v{n}',
      'review.noMarksForSkill': '当前版本没有待沉淀的标记',
      'review.absorbedAll': '所有标记都已沉淀',
      'review.quote': '引用',
      'review.pdfHint': 'PDF 预览使用浏览器阅读器；批改请在文字预览中进行。',
      'review.noPreview': '这个版本没有可预览的内容',
      'review.noPreviewBody': '下载文件查看，或重新生成。',
      'review.textPreview': '文本预览（该格式暂不支持页内批改）',
      'review.skillCurrent': '当前 Skill v{n}',
      'review.versionMarks': '版本标记',
      'review.selectCategory': '选择问题类型',
      'review.markedAt': '标记于',
      'templates.title': '模板库',
      'templates.subtitle': '统一管理 Word/Excel 模板，填写任务从库中引用',
      'templates.add': '添加模板',
      'templates.empty': '模板库为空',
      'templates.emptyBody': '上传常用的 Word/Excel 模板，填写任务可以直接引用。',
      'templates.kindDocx': 'Word 模板',
      'templates.kindXlsx': 'Excel 模板',
      'templates.kindOther': '其他文件',
      'templates.placeholders': '{n} 个占位符',
      'templates.size': '大小',
      'templates.updated': '更新于',
      'templates.view': '查看',
      'templates.deleteConfirm': '确认删除模板？使用它的任务需要先移除引用。',
      'templates.addTitle': '添加模板',
      'templates.name': '模板名称',
      'templates.namePlaceholder': '例如：部门月度统计表',
      'templates.description': '说明（可选）',
      'templates.descriptionPlaceholder': '这个模板适合什么填写任务',
      'templates.file': '模板文件',
      'templates.pathHint': '也可以输入本机绝对路径（由 Host 读取）',
      'templates.submit': '保存到模板库',
      'templates.created': '模板已加入模板库',
      'templates.viewTitle': '模板内容',
      'templates.noText': '没有可显示的文本',
      'templates.warning': '提取提示',
      'templates.uploadHint': '支持 DOCX、XLSX、DOC、PDF、TXT 等，最大 200 MB',
      'profile.importTitle': '导入档案 JSON',
      'profile.importHint': '用一个标准 JSON 文件一次填好档案，方便在不同电脑与插件版本之间迁移。',
      'profile.importFromFile': '从 JSON 文件导入',
      'profile.importPaste': '或直接粘贴 JSON',
      'profile.importPathPlaceholder': 'C:\\资料\\我的档案.profile.json',
      'profile.importFileHint': '插件只读取这个文件，不会复制或改动它。文件里可以有一个或多个档案。',
      'profile.importPreview': '预览',
      'profile.importPreviewCount': '文件里有 {n} 个档案',
      'profile.importPastePlaceholder': '{"format":"dsh-file-filling-profile","version":1,"profile":{"name":"…","role":"…"}}',
      'profile.importAction': '导入档案',
      'profile.imported': '已导入 {n} 个档案：{names}',
      'profile.duplicateTitle': '复制档案',
      'profile.duplicateHint': '复制出一份独立副本，改动副本不会影响原档案。',
      'profile.duplicateAction': '复制',
      'profile.duplicateShort': '复制',
      'profile.duplicateFrom': '来源：{name}',
      'profile.duplicated': '已复制为「{name}」',
      'profile.exportAction': '导出为 JSON',
      'profile.exportShort': '导出',
      'profile.exportAll': '导出全部',
      'profile.exported': '已导出 JSON 文件',
      'profile.exportEmpty': '还没有可导出的档案',
      'profile.formatTitle': 'JSON 格式说明',
      'profile.formatExample': '{\n  "format": "dsh-file-filling-profile",\n  "version": 1,\n  "profile": {\n    "name": "张三 · 综合处",\n    "role": "综合处副主任",\n    "organization": "示例单位综合处",\n    "background": "……",\n    "responsibilities": "……",\n    "style": "……",\n    "constraints": ["不得编造数据", "金额单位为万元"]\n  }\n}\n\n也可以把多个档案放在一个文件里：\n{ "format": "dsh-file-filling-profile", "version": 1, "profiles": [ { … }, { … } ] }\n\nname 必填，其余字段可省略；constraints 是字符串数组（用换行分隔的字符串也接受）。',
      'profiles.title': '填写人档案',
      'profiles.subtitle': '每个档案确定一个角色背景，只保存在本地数据库',
      'profiles.add': '新建档案',
      'profiles.empty': '还没有档案',
      'profiles.emptyBody': '创建你的第一个 Profile：角色、单位、职责和写作风格。',
      'profiles.name': '档案名称',
      'profiles.namePlaceholder': '例如：张三 · 综合处',
      'profiles.role': '角色定位',
      'profiles.rolePlaceholder': '例如：综合处副主任，负责月度统计与材料汇总',
      'profiles.organization': '单位/部门',
      'profiles.background': '背景',
      'profiles.backgroundPlaceholder': '经历、分管范围、常用口径…',
      'profiles.responsibilities': '职责范围',
      'profiles.style': '写作风格',
      'profiles.stylePlaceholder': '例如：简洁、正式、少用形容词',
      'profiles.constraints': '约束与禁忌（每行一条）',
      'profiles.save': '保存档案',
      'profiles.delete': '删除档案',
      'profiles.deleteConfirm': '确认删除档案？正在使用它的任务需要先更换档案。',
      'profiles.usedBy': '{n} 个任务使用',
      'profiles.createTask': '用此档案新建任务',
      'profiles.version': 'v{n}',
      'profiles.saved': '档案已保存',
      'profiles.created': '档案已创建',
      'profiles.editorTitle': '新建档案',
      'profiles.editorEditTitle': '编辑档案',
      'profiles.nameRequired': '请填写档案名称',
      'skills.title': '技能与类别',
      'skills.subtitle': '每类填写任务维护独立 Skill；批改经验写入新版本，历史可回溯',
      'skills.categories': '任务类别',
      'skills.skills': '技能',
      'skills.newSkill': '新建技能',
      'skills.newCategory': '新建类别',
      'skills.name': '名称',
      'skills.description': '描述',
      'skills.whenToUse': '何时使用',
      'skills.content': '规范内容',
      'skills.changelog': '变更说明',
      'skills.changelogPlaceholder': '这次改了什么、为什么',
      'skills.save': '保存为新版本',
      'skills.saved': '已保存为新版本',
      'skills.history': '历史版本',
      'skills.restore': '回溯',
      'skills.restoreConfirm': '把 v{n} 的内容恢复为一个新版本？',
      'skills.restored': '已回溯',
      'skills.current': 'v{n}',
      'skills.registered': '已注册为 DSH Skill',
      'skills.noContent': '没有内容',
      'skills.tasks': '{n} 个任务',
      'skills.categoryName': '类别名称',
      'skills.selectSkill': '关联 Skill',
      'skills.createCategory': '创建类别',
      'skills.deleteCategoryConfirm': '确认删除类别？',
      'skills.builtin': '内置',
      'skills.editorTitle': '编辑技能',
      'skills.newSkillTitle': '新建技能',
      'skills.newCategoryTitle': '新建类别',
      'skills.skeleton': '# 新填写规范\n\n## 适用范围\n\n## 填写方法\n\n## 常见错误\n\n## 交付前自检\n',
      'skills.changed': '技能已更新',
      'skills.versionHistory': '版本',
      'skills.categoryCreated': '类别已创建',
      'skills.skillCreated': '技能已创建',
      'skills.selectSkillRequired': '请选择关联 Skill',
      'skills.categoryNameRequired': '请填写类别名称',
      'settings.title': '设置',
      'settings.data': '数据位置',
      'settings.dataHint': '所有档案、Skill、任务、批改与文件变更历史都保存在这里；生成的文件也在本地。',
      'settings.formats': '默认输出格式',
      'settings.converter': 'PDF/DOC 转换方式',
      'settings.converterAuto': '自动（优先 Microsoft Office，其次 LibreOffice）',
      'settings.converterWord': '仅 Microsoft Office',
      'settings.converterSoffice': '仅 LibreOffice',
      'settings.converterOff': '关闭转换',
      'settings.model': '模型路由',
      'settings.modelHint': '留空使用 DSH 当前默认模型。',
      'settings.provider': '提供方',
      'settings.modelName': '模型',
      'settings.maxTokens': '单次最大输出 tokens',
      'settings.autoParse': '添加要求/参考文件后自动解析',
      'settings.save': '保存设置',
      'settings.saved': '设置已保存',
      'settings.converters': '转换器',
      'settings.officeAvailable': 'Microsoft Office：在当前平台可用时自动尝试',
      'settings.sofficeAvailable': 'LibreOffice：已检测到',
      'settings.sofficeMissing': 'LibreOffice：未检测到',
      'settings.currentRoute': '当前模型路由',
      'settings.routeDefault': '未固定：使用 DSH 当前默认模型（可能是在线供应商）',
      'settings.privacy': '隐私',
      'settings.privacyBody': 'Profile、Skill、任务、模板与材料的路径、解析结果、批改与变更历史都保存在本地数据库，生成的文件也在本地。插件自己不收集、不上传任何数据，但填写与解析由智能体调用模型 API 完成：点击「解析」或「生成」时，相关内容会发送给 DSH 中配置的模型供应商。若要确保数据不出本机，请使用在本机运行的模型服务。',
      'settings.localOnly': '本地接口仅接受本机回环请求',
      'parsed.title': '解析结果',
      'parsed.summary': '摘要',
      'parsed.requirements': '明确要求',
      'parsed.keyPoints': '关键要点',
      'parsed.dataPoints': '可用事实与数据',
      'parsed.style': '格式与口径',
      'parsed.constraints': '约束',
      'parsed.risks': '风险与待确认',
      'parsed.excerpt': '原文摘录',
      'parsed.provider': '解析模型',
      'parsed.localNote': '未调用模型，以上为本地规则提取。',
      'modal.fileTooLarge': '文件超过 200 MB 限制',
      'modal.noFile': '请选择文件或填写本机路径',
      'modal.selected': '已选择：{name}',
      'mark.info-error': '信息错误',
      'mark.needs-work': '需要改进',
      'mark.delete': '需要删除',
      'mark.format': '格式问题',
      'mark.table': '表格错误',
      'mark.image': '图片错误',
      'mark.missing': '内容缺失',
      'mark.other': '其他',
      'tone.error': '错误',
      'tone.warn': '需改进',
      'tone.info': '提示',
      'tone.idle': '其他',
      'modal.closeLabel': '关闭',
      'tasks.created': '任务已创建',
      'detail.templateMissing': '模板文件已移动或删除，请重新指定',
      'errors.pasteEmpty': '请先输入内容',
      'templates.removeFromTask': '移除模板「{name}」？只影响当前任务，模板文件不会被改动。',
      'parse.allOk': '全部解析完成',
      'parse.partial': '解析完成：成功 {ok} 个，失败 {failed} 个',
      'review.thisVersion': '本版本 {n} 条',
      'review.allVersions': '全部 {n} 条',
      'detail.step4DescXlsx': '填写智能体按类别 Skill 填写 Excel 模板，生成 XLSX 与 PDF',
      'gen.needProfileHint': '还没有选择填写人档案：先在步骤 1 选择，否则生成会失败',
      'gen.progress': '进度 {n}%',
      'history.title': '变更历史',
      'mark.multiBlock': '批改标记只能覆盖同一段落内的文字',
      'mark.keyboardHint': '选中文字后即可标记；也可以用 Shift+方向键选择后点击「标记选中文字」',
      'mark.markSelection': '标记选中文字',
      'review.skillTarget': '写入「{name}」v{next}（当前 v{current}）',
      'review.hideCurrent': '收起当前 Skill',
      'review.showCurrent': '对比当前 Skill',
      'errors.skillContent': '请填写技能名称，并写入至少 50 字的规范内容',
    }

    const en = {
      'app.title': 'File filling workbench',
      'app.subtitle': 'Local-first filling tasks, profiles, templates and review memory',
      'app.crashed': 'This page hit an error',
      'app.crashedBody': 'Something failed while rendering; your data is still stored locally. Try again, or reload the page.',
      'app.reload': 'Reload page',
      'tutorial.open': 'Guide',
      'tutorial.openHint': 'Follow the highlights, one step at a time',
      'tutorial.title': 'Getting started',
      'tutorial.subtitle': 'Follow the highlights: about two minutes.',
      'tutorial.exit': 'Exit tour',
      'tutorial.prev': 'Back',
      'tutorial.next': 'Next',
      'tutorial.done': 'Start using it',
      'tutorial.artLabel': 'Illustration',
      'tutorial.artProfile': 'Profile',
      'tutorial.artTemplate': 'Template',
      'tutorial.artMaterials': 'Materials',
      'tutorial.artOutput': 'Draft',
      'tutorial.artConstraints': 'Rules',
      'tutorial.artTaskName': 'Task name',
      'tutorial.artCategory': 'Category',
      'tutorial.artProfilePick': 'Pick profile',
      'tutorial.artAi': 'AI',
      'tutorial.artGenerate': 'Generate',
      'tutorial.artLatest': 'latest',
      'tutorial.artFork': 'fork',
      'tutorial.artMark': 'Review',
      'tutorial.artPlaceholder': 'placeholders',
      'tutorial.goProfiles': 'Open Profiles',
      'tutorial.goTasks': 'Open Tasks',
      'tutorial.goSkills': 'Open Skills',
      'tutorial.goRecognize': 'Open Recognition',
      'tutorial.goManager': 'Open Task management',
      'tutorial.goSettings': 'Open Settings',
      'tutorial.s1.title': 'One picture, the whole idea',
      'tutorial.s1.line': 'Profile + template + materials → the agent writes in place.',
      'tutorial.s1.hint': 'Now let us point at each part in order.',
      'tutorial.s2.title': 'Start with a profile',
      'tutorial.s2.line': 'It says who is filling: role, unit, style, rules.',
      'tutorial.s2.hint': 'The highlight is New profile; you can also import JSON.',
      'tutorial.s3.title': 'Then create a task',
      'tutorial.s3.line': 'One task is one deliverable — pick the category and profile here.',
      'tutorial.s3.hint': 'Same form every month? Create it once and swap the data.',
      'tutorial.s4.title': 'Point at the template',
      'tutorial.s4.line': 'The form your unit sends out; Browse takes effect immediately.',
      'tutorial.s4.hint': 'No placeholders is fine: only the blanks are written.',
      'tutorial.s5.title': 'Add the requirements',
      'tutorial.s5.line': 'Hard rules go here — standards, length, formatting. Then Parse.',
      'tutorial.s5.hint': '',
      'tutorial.s6.title': 'Add references',
      'tutorial.s6.line': 'Last report, data workbook. Its figures win; gaps stay marked.',
      'tutorial.s6.hint': '',
      'tutorial.s7.title': 'Write the intent',
      'tutorial.s7.line': 'Your own words count most: how to write, what never to change.',
      'tutorial.s7.hint': 'e.g. match last month, add no sections.',
      'tutorial.s8.title': 'Generate',
      'tutorial.s8.line': 'This produces the draft plus DOCX, DOC and PDF.',
      'tutorial.s8.hint': 'Not happy? Change the material and generate again.',
      'tutorial.s9.title': 'The render column',
      'tutorial.s9.line': 'Read the current version without downloading; drag the splitter.',
      'tutorial.s10.title': 'The version timeline',
      'tutorial.s10.line': 'One chip per version with its time; viewing an old one keeps newer ones.',
      'tutorial.s10.hint': 'Generating from an old version forks; open the fork to compare materials.',
      'tutorial.s11.title': 'Marks become skills',
      'tutorial.s11.line': 'Enough marks distil into the category’s writing standard.',
      'tutorial.s11.hint': 'The same mistake should not come back.',
      'tutorial.s12.title': 'Only a scan?',
      'tutorial.s12.line': 'Recognition rebuilds images, scans and garbled files into a template.',
      'tutorial.s12.hint': 'Images are OCR-ed locally, never uploaded.',
      'tutorial.s13.title': 'Finding tasks later',
      'tutorial.s13.line': 'One searchable table, with batch archive and delete.',
      'tutorial.s13.hint': 'Archiving only hides; deleting keeps files on disk.',
      'tutorial.s14.title': 'And the settings',
      'tutorial.s14.line': 'Model route and data flow: what stays local, what is sent.',
      'tutorial.s14.hint': 'For nothing to leave the machine, use a local model.',
      'tutorial.s9.hint': 'Select text inside it to mark it up.',
      'app.localStore': 'Profiles and history stay local',
      'app.modelNotice': 'Data goes to the model provider when called',
      'app.modelNoticeHint': 'See what is sent and how to keep it on this machine',
      'privacy.title': 'Where your data goes',
      'privacy.intro': 'The plugin itself collects and uploads nothing; but filling and parsing both run through the agent calling a model API, so that content is sent to the model provider configured in DSH while the call runs.',
      'privacy.stays': 'Stays on this machine',
      'privacy.stays1': 'Profiles, categories and skills with their version history.',
      'privacy.stays2': 'Tasks, the paths of template and material files, parse results, version metadata, review marks and change history.',
      'privacy.stays3': 'Generated files; your template and material files always stay where you pointed, the plugin never copies them.',
      'privacy.leaves': 'Sent to the provider when the model is called',
      'privacy.leaves1': 'When parsing: the text of that requirement/reference file, plus the task name and category.',
      'privacy.leaves2': 'When generating: profile fields, the template structure and text, parsed material, your intent and principles, and the previous version text with its review marks.',
      'privacy.leaves3': 'When distilling a skill: that category skill text and the review marks of the version.',
      'privacy.leavesNote': 'It goes to the model route you selected in DSH; whether that provider retains or trains on the content is governed by their terms and cannot be controlled by this plugin.',
      'privacy.localModelTitle': 'To keep everything on this machine',
      'privacy.localModel': 'Point DSH at a model served on this machine, for example an OpenAI-compatible inference server running on localhost configured as a DSH provider. Then the model calls the agent makes never leave the host.',
      'privacy.openSettings': 'Open settings to review the model route',
      'privacy.gotIt': 'Got it',
      'app.local': 'Local database',
      'app.refresh': 'Refresh',
      'app.loading': 'Reading the local workbench…',
      'app.loadError': 'Cannot read the local workbench',
      'app.loadErrorBody': 'Check that the plugin is enabled, then refresh the page.',
      'app.retry': 'Retry',
      'app.saved': 'Saved',
      'app.failed': 'Operation failed',
      'app.copy': 'Copy',
      'app.copied': 'Copied',
      'app.version': 'Version',
      'app.current': 'Current',
      'app.none': 'None yet',
      'app.optional': 'Optional',
      'app.required': 'Required',
      'app.confirm': 'Confirm',
      'app.cancel': 'Cancel',
      'app.close': 'Close',
      'app.delete': 'Delete',
      'app.edit': 'Edit',
      'app.save': 'Save',
      'app.add': 'Add',
      'app.upload': 'Upload file',
      'app.browse': 'Choose file',
      'app.path': 'Local path',
      'app.download': 'Download',
      'app.preview': 'Preview',
      'app.back': 'Back',
      'app.category': 'Category',
      'app.profile': 'Profile',
      'app.task': 'Task',
      'app.template': 'Template',
      'app.skill': 'Skill',
      'app.settings': 'Settings',
      'app.bytes': 'bytes',
      'app.unknown': 'Unknown',
      'tab.tasks': 'Filling tasks',
      'tab.templates': 'Templates',
      'tab.profiles': 'Profiles',
      'tab.skills': 'Skills & categories',
      'tab.settings': 'Settings',
      'manager.selectAll': 'Select all',
      'manager.selectOne': 'Select task "{name}"',
      'manager.selectHint': 'Tick the boxes on the left to act on several tasks',
      'manager.selectedN': '{n} selected',
      'manager.archive': 'Archive',
      'manager.unarchive': 'Restore',
      'manager.deleteSelected': 'Delete selected',
      'manager.deleteNTitle': 'Delete {n} tasks',
      'manager.deleteBatchHint': 'Deleting removes the tasks and their version history from the database; files already generated stay on disk.',
      'manager.deleteBatchConfirm': 'Delete',
      'manager.deletedN': 'Deleted {n} tasks',
      'manager.archivedN': 'Archived {n} tasks',
      'manager.unarchivedN': 'Restored {n} tasks',
      'manager.partial': '{n} done, {failed} failed',
      'manager.showArchived': 'Show archived ({n})',
      'manager.archivedTag': 'Archived',
      'manager.archivedHidden': '{n} archived task(s) are hidden; tick "Show archived" above to see them.',
      'manager.title': 'Task management',
      'manager.hint': 'Click any row to open that task and continue filling; deleting a task never deletes files already generated.',
      'manager.search': 'Search task, category or profile',
      'manager.allCategories': 'All categories',
      'manager.sortUpdated': 'By last update',
      'manager.sortVersions': 'By version count',
      'manager.sortMarks': 'By open marks',
      'manager.sortName': 'By name',
      'manager.colName': 'Task',
      'manager.colCategory': 'Category',
      'manager.colProfile': 'Profile',
      'manager.colVersions': 'Versions',
      'manager.colMarks': 'Open marks',
      'manager.colStatus': 'Status',
      'manager.colUpdated': 'Updated',
      'manager.open': 'Open',
      'manager.continue': 'Resume',
      'manager.generated': 'Has versions',
      'manager.draft': 'Not filled yet',
      'manager.running': 'Generating',
      'manager.noVersion': 'No version yet',
      'manager.noMatch': 'No matching task',
      'manager.emptyBody': 'Once you create a task, every task is listed here so you can come back or clean up.',
      'manager.deleteTitle': 'Delete task',
      'manager.deleteBody': 'Delete task "{name}"? The task and its version history are removed from the database; files already generated stay on disk.',
      'manager.deleted': 'Task deleted',
      'tasks.title': 'Filling tasks',
      'tasks.subtitle': 'Start from a task: pick a profile, add templates and requirements, generate, review, iterate',
      'tasks.create': 'New filling task',
      'tasks.emptyTitle': 'No filling task yet',
      'tasks.emptyBody': 'Create your first task: choose a profile for your background and role, then add templates and requirements.',
      'tasks.noneSelected': 'Choose a filling task on the left',
      'tasks.currentVersion': 'Current v{n}',
      'tasks.versions': '{n} versions',
      'tasks.marks': '{n} marks',
      'tasks.lastFailed': 'Last generation failed',
      'tasks.searchPlaceholder': 'Search task name, category or profile',
      'tasks.noMatch': 'No matching task',
      'tasks.deleteConfirm': 'Deleting the task keeps generated files on disk but removes the task and version history from the database. Delete?',
      'tasks.count': '{n} tasks',
      'create.title': 'New filling task',
      'create.name': 'Task name',
      'create.namePlaceholder': 'e.g. November 2026 department monthly report',
      'create.category': 'Category',
      'create.profile': 'Fill-in profile',
      'create.profileHint': 'The profile sets the background and role, and stays in the local database.',
      'create.noProfile': 'No profile yet',
      'create.noProfileBody': 'Create a profile before creating a task.',
      'create.createProfile': 'New profile',
      'create.submit': 'Create task',
      'create.nameRequired': 'Enter a task name',
      'create.profileRequired': 'Choose a profile',
      'detail.addFile': 'Choose file',
      'detail.pasteContent': 'Paste content',
      'detail.noPath': '(no file location yet)',
      'detail.inputMissing': 'File moved or deleted',
      'detail.confirmTemplate': 'Use this template',
      'templates.notStored': 'Templates are not imported or copied: the plugin reads the location you point at, only when generating.',
      'tab.manager': 'Task management',
      'branch.noRequirement': 'No requirement files on this branch',
      'branch.noReference': 'No reference files on this branch',
      'branch.noIntent': 'No intent written on this branch',
      'branch.viewThis': 'View this branch',
      'branch.switchTo': 'Switch to this branch',
      'tab.recognize': 'Template recognition',
      'pane.title': 'Rendered file',
      'pane.empty': 'Nothing to render yet',
      'pane.emptyBody': 'Point at a template on the left and the file the agent is editing appears here.',
      'pane.noTemplateYet': 'No template yet',
      'pane.noHistory': 'No version yet',
      'pane.timeline': 'Version timeline',
      'pane.nodes': 'versions',
      'xlsx.sheets': 'Worksheets',
      'xlsx.sheetOf': 'Sheet {index} of {total} · {name}',
      'pane.branch': 'Branch',
      'pane.branches': 'Branches',
      'pane.branchTitle': 'Branches from this fork point',
      'pane.branchHint': 'Pick a branch and the timeline shows only that branch',
      'pane.latest': 'Latest',
      'pane.viewing': 'Viewing',
      'pane.currentBranch': 'Current',
      'pane.resize': 'Drag to resize the render column',
      'recognize.title': 'Template recognition',
      'recognize.subtitle': 'Hand a photo, scan or garbled document to the agent and get a usable Word template back',
      'recognize.add': 'Choose file',
      'recognize.empty': 'No recognition yet',
      'recognize.emptyBody': 'Pick a template photo or scan and the agent builds an initial template.',
      'recognize.pick': 'Select a recognition',
      'recognize.pickBody': 'The generated template renders in the column on the right.',
      'recognize.run': 'Recognize',
      'recognize.running': 'Recognizing…',
      'recognize.started': 'Recognition started',
      'recognize.done': 'Recognition finished',
      'recognize.failed': 'Recognition failed',
      'recognize.attempts': 'results',
      'recognize.noAttempt': 'No result yet',
      'recognize.created': 'Added to recognition',
      'recognize.hint': 'The plugin only reads the file you chose; the generated template is stored locally, so you can keep editing it in another app and then point a filling task at it.',
      'recognize.copyName': 'Copy file name',      'picker.recognizeTitle': 'Choose the file to recognize',
      'picker.templateTitle': 'Choose a template file',
      'picker.inputTitle': 'Choose a requirement or reference file',
      'picker.home': 'Home',
      'picker.up': 'Up',
      'picker.refresh': 'Refresh',
      'picker.empty': 'No usable file in this folder',
      'picker.pickFileFirst': 'Choose a file first',
      'picker.loading': 'Reading the folder…',
      'picker.manual': 'Or type an absolute path',
      'picker.manualPlaceholder': 'C:\\Docs\\monthly-template.docx',
      'picker.inspect': 'Inspect',
      'picker.confirm': 'Use this file',
      'picker.confirmTemplate': 'Use this template',
      'picker.reading': 'Reading the chosen file…',
      'picker.onlyRead': 'The plugin only reads this file; nothing is copied into the workbench folder.',
      'picker.placeholders': 'Placeholders',
      'picker.noPlaceholders': 'No {{field}} placeholders found',
      'picker.preview': 'Content preview',
      'picker.kindDocx': 'Word template',
      'picker.kindXlsx': 'Excel template',
      'detail.step1': 'Choose a profile',
      'detail.subtabPrepare': 'Materials',
      'detail.subtabReview': 'Versions & review',
      'detail.step4DescXlsx': 'The filling agent fills the Excel template and writes XLSX and PDF',
      'history.title': 'Change history',
      'history.empty': 'No entry yet',
      'gen.progress': 'Progress {n}%',
      'gen.needProfileHint': 'No profile selected: choose one in step 1 or generation will fail',
      'gen.blocked': 'Choose a profile first',
      'parse.partial': 'Parsing finished: {ok} succeeded, {failed} failed',
      'parse.allOk': 'All inputs parsed',
      'parse.failedDetail': 'Failure',
      'mark.multiBlock': 'A review mark can only cover text inside one paragraph',
      'mark.keyboardHint': 'Select text to mark it; with Shift+arrows, select then use Mark selected text',
      'mark.markSelection': 'Mark selected text',
      'review.thisVersion': 'This version: {n}',
      'review.allVersions': 'All versions: {n}',
      'review.skillTarget': 'Writes into "{name}" v{next} (currently v{current})',
      'review.showCurrent': 'Compare current skill',
      'review.hideCurrent': 'Hide current skill',
      'tasks.created': 'Task created',
      'templates.placeholdersLabel': 'Placeholders',
      'templates.removeFromTask': 'Remove template "{name}" from this task? The template stays in the library.',
      'mode.agent': 'Agent generated',
      'mode.docx-fill': 'Word template fill',
      'mode.xlsx-fill': 'Excel template fill',
      'mode.document': 'Structured document',
      'errors.skillContent': 'Enter a skill name and at least 50 characters of content',
      'errors.templateRequired': 'Choose a template file and enter a template name',
      'errors.pasteEmpty': 'Type some content first',
      'errors.nameRequired': 'Enter a name',
      'settings.advanced': 'Model and advanced settings',
      'settings.advancedHint': 'Leave blank to use the current DSH default model; ordinary filling needs no change.',
      'modal.closeLabel': 'Close',      'detail.step1Desc': 'Sets the background, role and writing style',
      'detail.step2': 'Templates, requirements and references',
      'detail.step2Desc': 'The primary template sets the layout; requirements and reference files are parsed by the agent',
      'detail.step3': 'Intent and principles',
      'detail.step3Desc': 'Write goals, principles and extra notes; upload or paste reference material in the previous step',
      'detail.step4': 'Generate files',
      'detail.step4Desc': 'The filling agent follows the category skill and writes DOCX, DOC and PDF',
      'detail.changeProfile': 'Change profile',
      'detail.manageProfiles': 'Manage profiles',
      'detail.templates': 'Templates',
      'detail.primary': 'Primary',
      'detail.setPrimary': 'Set as primary',
      'detail.removeTemplate': 'Remove template',
      'detail.addTemplate': 'Add template',
      'detail.fromLibrary': 'Choose from library',
      'detail.uploadTemplate': 'Upload template',
      'detail.requirements': 'Requirements',
      'detail.addRequirement': 'Upload requirement',
      'detail.pasteRequirement': 'Paste requirement',
      'detail.references': 'References',
      'detail.addReference': 'Upload reference',
      'detail.pasteReference': 'Paste content',
      'detail.intent': 'Intent and principles',
      'detail.intentPlaceholder': 'e.g. formal tone, only 2026 data, no more than 3 pages, focus on progress and risks…',
      'detail.principles': 'Principles (optional)',
      'detail.notes': 'Extra notes (optional)',
      'detail.saveIntent': 'Save intent',
      'detail.intentSaved': 'Intent saved',
      'detail.intentDirty': 'Unsaved changes',
      'detail.noProfileTitle': 'No profile selected',
      'detail.noProfileBody': 'Choose a profile before generating files.',
      'detail.noTemplate': 'No template yet',
      'detail.noTemplateBody': 'Upload a Word/Excel template or choose one from the library. You can also generate a standard document without a template.',
      'detail.noRequirement': 'No requirements yet',
      'detail.noRequirementBody': 'Upload a requirement file or paste the key points.',
      'detail.noReference': 'No references yet',
      'detail.noReferenceBody': 'Upload statistics, previous documents or paste key content.',
      'detail.parse': 'Parse',
      'detail.parsing': 'Parsing…',
      'detail.parseAll': 'Parse all',
      'detail.parsed': 'Parsed',
      'detail.localParsed': 'Local extract',
      'detail.parseFailed': 'Parse failed',
      'detail.raw': 'Not parsed',
      'detail.viewParsed': 'View result',
      'detail.remove': 'Remove',
      'detail.openFile': 'Download original',
      'detail.warning': 'Extraction note',
      'detail.manual': 'Pasted',
      'detail.savedProfile': 'Profile changed; new versions use the new background',
      'gen.formats': 'Output formats',
      'gen.docx': 'DOCX (default)',
      'gen.doc': 'DOC',
      'gen.pdf': 'PDF',
      'gen.xlsx': 'XLSX',
      'gen.button': 'Generate new version',
      'gen.generating': 'Generating…',
      'gen.cancel': 'Cancel generation',
      'gen.stage': 'Stage',
      'gen.ready': 'Last generation finished',
      'gen.failed': 'Last generation failed',
      'gen.cancelled': 'Last generation was cancelled',
      'gen.hint': 'Generation calls the model configured in DSH; profiles and materials stay in the local database.',
      'gen.openDir': 'Open folder',
      'gen.openDirHint': 'Reveal this task’s folder: it holds the working copy in work/ and every version in history/',
      'gen.openDirFailed': 'Could not open the folder',
      'gen.needProfile': 'Choose a profile first',
      'gen.done': 'Generated v{n}',
      'gen.warnings': 'Generation notes',
      'gen.retry': 'Retry conversion',
      'gen.retried': 'Conversion retried',
      'gen.failedDetail': 'Reason',
      'ver.title': 'Version history',
      'ver.subtitle': 'Old versions and files are kept forever for review and rollback',
      'ver.current': 'Current version',
      'ver.history': 'History',
      'ver.view': 'View',
      'ver.backToCurrent': 'Back to current',
      'ver.readonly': 'History versions are read-only; marks belong to the version they reviewed',
      'ver.summary': 'Summary',
      'ver.changes': 'Changes',
      'ver.notes': 'To fill in',
      'ver.model': 'Model',
      'ver.marks': '{n} marks',
      'ver.empty': 'No version yet',
      'ver.emptyBody': 'Finish the materials above, then choose Generate new version.',
      'ver.download': 'Download',
      'ver.pdfPreview': 'PDF preview',
      'ver.files': 'Files',
      'ver.warning': 'Notes',
      'ver.noneMissing': 'No missing format',
      'review.title': 'Review',
      'review.desc': 'Select text in the preview, mark the problem type, and the marks become skill experience for this task category.',
      'review.selectHint': 'Select text to mark it',
      'review.markTitle': 'Mark a problem',
      'review.category': 'Problem type',
      'review.note': 'Note (optional)',
      'review.notePlaceholder': 'e.g. the amount here should be 1.28 million, not 128',
      'review.saveMark': 'Save mark',
      'review.marks': 'Review marks',
      'review.noMarks': 'No mark yet',
      'review.noMarksBody': 'Select text in the preview and choose Wrong fact, Needs work, and so on.',
      'review.markAdded': 'Mark added',
      'review.deleteMark': 'Delete mark',
      'review.deleteConfirm': 'Delete this review mark?',
      'review.absorbed': 'Absorbed',
      'review.open': 'Pending',
      'review.locate': 'Locate',
      'review.improveSkill': 'Absorb into skill',
      'review.improving': 'The agent is summarizing…',
      'review.proposalTitle': 'Skill improvement',
      'review.proposalDesc': 'The agent generalizes the marks into reusable rules; confirm to write a new skill version.',
      'review.proposalSummary': 'Summary',
      'review.proposalContent': 'Skill content (editable)',
      'review.apply': 'Apply as new skill version',
      'review.applyHint': 'Old skill versions are kept and can be restored.',
      'review.applied': 'Skill updated to v{n}',
      'review.noMarksForSkill': 'No pending marks on this version',
      'review.absorbedAll': 'All marks are absorbed',
      'review.quote': 'Quote',
      'review.pdfHint': 'PDF preview uses the browser reader; mark on the text preview.',
      'review.noPreview': 'This version has no preview',
      'review.noPreviewBody': 'Download the file or generate again.',
      'review.textPreview': 'Text preview (this format cannot be marked in-page)',
      'review.skillCurrent': 'Current skill v{n}',
      'review.versionMarks': 'Version marks',
      'review.selectCategory': 'Choose a problem type',
      'review.markedAt': 'Marked at',
      'templates.title': 'Template library',
      'templates.subtitle': 'Manage Word/Excel templates; tasks reference them',
      'templates.add': 'Add template',
      'templates.empty': 'The template library is empty',
      'templates.emptyBody': 'Upload reusable Word/Excel templates, then reference them from filling tasks.',
      'templates.kindDocx': 'Word template',
      'templates.kindXlsx': 'Excel template',
      'templates.kindOther': 'Other file',
      'templates.placeholders': '{n} placeholders',
      'templates.size': 'Size',
      'templates.updated': 'Updated',
      'templates.view': 'View',
      'templates.deleteConfirm': 'Delete this template? Tasks using it must remove the reference first.',
      'templates.addTitle': 'Add template',
      'templates.name': 'Template name',
      'templates.namePlaceholder': 'e.g. Department monthly statistics',
      'templates.description': 'Description (optional)',
      'templates.descriptionPlaceholder': 'What filling task is this template for?',
      'templates.file': 'Template file',
      'templates.pathHint': 'You can also enter an absolute local path (read by the Host)',
      'templates.submit': 'Save to library',
      'templates.created': 'Template added to the library',
      'templates.viewTitle': 'Template content',
      'templates.noText': 'No displayable text',
      'templates.warning': 'Extraction note',
      'templates.uploadHint': 'DOCX, XLSX, DOC, PDF, TXT and more; up to 200 MB',
      'profile.importTitle': 'Import profiles from JSON',
      'profile.importHint': 'Fill a profile from one standard JSON file, so it moves cleanly between machines and plugin versions.',
      'profile.importFromFile': 'From a JSON file',
      'profile.importPaste': 'Or paste JSON',
      'profile.importPathPlaceholder': 'C:\\Docs\\my-profile.profile.json',
      'profile.importFileHint': 'The plugin only reads this file; it is never copied or modified. One or many profiles may be inside.',
      'profile.importPreview': 'Preview',
      'profile.importPreviewCount': '{n} profile(s) in this file',
      'profile.importPastePlaceholder': '{"format":"dsh-file-filling-profile","version":1,"profile":{"name":"…","role":"…"}}',
      'profile.importAction': 'Import profiles',
      'profile.imported': 'Imported {n} profile(s): {names}',
      'profile.duplicateTitle': 'Duplicate profile',
      'profile.duplicateHint': 'Creates an independent copy; editing it leaves the original untouched.',
      'profile.duplicateAction': 'Duplicate',
      'profile.duplicateShort': 'Copy',
      'profile.duplicateFrom': 'Copied from: {name}',
      'profile.duplicated': 'Duplicated as "{name}"',
      'profile.exportAction': 'Export as JSON',
      'profile.exportShort': 'Export',
      'profile.exportAll': 'Export all',
      'profile.exported': 'JSON file exported',
      'profile.exportEmpty': 'No profile to export yet',
      'profile.formatTitle': 'JSON format',
      'profile.formatExample': '{\n  "format": "dsh-file-filling-profile",\n  "version": 1,\n  "profile": {\n    "name": "Zhang San · General office",\n    "role": "Deputy director",\n    "organization": "Example organization",\n    "background": "…",\n    "responsibilities": "…",\n    "style": "…",\n    "constraints": ["no invented data", "amounts in 10k CNY"]\n  }\n}\n\nSeveral profiles may share one file:\n{ "format": "dsh-file-filling-profile", "version": 1, "profiles": [ { … }, { … } ] }\n\nname is required, every other field is optional; constraints is an array of strings (a newline-separated string also works).',
      'profiles.title': 'Fill-in profiles',
      'profiles.subtitle': 'Each profile fixes one background and role, stored only in the local database',
      'profiles.add': 'New profile',
      'profiles.empty': 'No profile yet',
      'profiles.emptyBody': 'Create your first profile: role, organization, responsibilities and writing style.',
      'profiles.name': 'Profile name',
      'profiles.namePlaceholder': 'e.g. Zhang San · General office',
      'profiles.role': 'Role',
      'profiles.rolePlaceholder': 'e.g. Deputy director, monthly statistics and reporting',
      'profiles.organization': 'Organization',
      'profiles.background': 'Background',
      'profiles.backgroundPlaceholder': 'Experience, scope, common conventions…',
      'profiles.responsibilities': 'Responsibilities',
      'profiles.style': 'Writing style',
      'profiles.stylePlaceholder': 'e.g. concise, formal, few adjectives',
      'profiles.constraints': 'Constraints (one per line)',
      'profiles.save': 'Save profile',
      'profiles.delete': 'Delete profile',
      'profiles.deleteConfirm': 'Delete this profile? Tasks using it must switch to another profile first.',
      'profiles.usedBy': 'Used by {n} tasks',
      'profiles.createTask': 'Create a task with this profile',
      'profiles.version': 'v{n}',
      'profiles.saved': 'Profile saved',
      'profiles.created': 'Profile created',
      'profiles.editorTitle': 'New profile',
      'profiles.editorEditTitle': 'Edit profile',
      'profiles.nameRequired': 'Enter a profile name',
      'skills.title': 'Skills & categories',
      'skills.subtitle': 'Each category keeps its own skill; review experience becomes a new version with full history',
      'skills.categories': 'Task categories',
      'skills.skills': 'Skills',
      'skills.newSkill': 'New skill',
      'skills.newCategory': 'New category',
      'skills.name': 'Name',
      'skills.description': 'Description',
      'skills.whenToUse': 'When to use',
      'skills.content': 'Skill content',
      'skills.changelog': 'Change note',
      'skills.changelogPlaceholder': 'What changed and why',
      'skills.save': 'Save as new version',
      'skills.saved': 'Saved as a new version',
      'skills.history': 'Version history',
      'skills.restore': 'Restore',
      'skills.restoreConfirm': 'Restore v{n} as a new version?',
      'skills.restored': 'Restored',
      'skills.current': 'v{n}',
      'skills.registered': 'Registered as a DSH skill',
      'skills.noContent': 'No content',
      'skills.tasks': '{n} tasks',
      'skills.categoryName': 'Category name',
      'skills.selectSkill': 'Skill',
      'skills.createCategory': 'Create category',
      'skills.deleteCategoryConfirm': 'Delete this category?',
      'skills.builtin': 'Built in',
      'skills.editorTitle': 'Edit skill',
      'skills.newSkillTitle': 'New skill',
      'skills.newCategoryTitle': 'New category',
      'skills.skeleton': '# New filling standard\n\n## Scope\n\n## How to fill\n\n## Common mistakes\n\n## Pre-delivery check\n',
      'skills.changed': 'Skill updated',
      'skills.versionHistory': 'Versions',
      'skills.categoryCreated': 'Category created',
      'skills.skillCreated': 'Skill created',
      'skills.selectSkillRequired': 'Choose a skill',
      'skills.categoryNameRequired': 'Enter a category name',
      'settings.title': 'Settings',
      'settings.data': 'Data location',
      'settings.dataHint': 'All profiles, skills, tasks, review marks and file history live here; generated files stay local too.',
      'settings.formats': 'Default output formats',
      'settings.converter': 'PDF/DOC converter',
      'settings.converterAuto': 'Auto (Microsoft Office first, then LibreOffice)',
      'settings.converterWord': 'Microsoft Office only',
      'settings.converterSoffice': 'LibreOffice only',
      'settings.converterOff': 'Off',
      'settings.model': 'Model route',
      'settings.modelHint': 'Leave blank to use the current DSH default model.',
      'settings.provider': 'Provider',
      'settings.modelName': 'Model',
      'settings.maxTokens': 'Max output tokens per call',
      'settings.autoParse': 'Parse requirement/reference files right after upload',
      'settings.save': 'Save settings',
      'settings.saved': 'Settings saved',
      'settings.converters': 'Converters',
      'settings.officeAvailable': 'Microsoft Office: attempted automatically where the platform allows',
      'settings.sofficeAvailable': 'LibreOffice: detected',
      'settings.sofficeMissing': 'LibreOffice: not detected',
      'settings.currentRoute': 'Current model route',
      'settings.routeDefault': 'Not pinned: uses the current DSH default model (possibly a hosted provider)',
      'settings.privacy': 'Privacy',
      'settings.privacyBody': 'Profiles, skills, tasks, the paths of templates and materials, parse results, review marks and change history stay in the local database, and generated files stay on disk. The plugin itself collects and uploads nothing, but filling and parsing run through the agent calling a model API: pressing Parse or Generate sends the relevant content to the model provider configured in DSH. To keep everything on this machine, use a model served locally.',
      'settings.localOnly': 'The local API accepts loopback requests only',
      'parsed.title': 'Parse result',
      'parsed.summary': 'Summary',
      'parsed.requirements': 'Explicit requirements',
      'parsed.keyPoints': 'Key points',
      'parsed.dataPoints': 'Facts and data',
      'parsed.style': 'Format and conventions',
      'parsed.constraints': 'Constraints',
      'parsed.risks': 'Risks and open questions',
      'parsed.excerpt': 'Source excerpt',
      'parsed.provider': 'Parsing model',
      'parsed.localNote': 'No model call was made; this is a local rule-based extract.',
      'modal.fileTooLarge': 'File exceeds the 200 MB limit',
      'modal.noFile': 'Choose a file or enter a local path',
      'modal.selected': 'Selected: {name}',
      'mark.info-error': 'Wrong fact',
      'mark.needs-work': 'Needs work',
      'mark.delete': 'Remove',
      'mark.format': 'Formatting',
      'mark.table': 'Table',
      'mark.image': 'Image',
      'mark.missing': 'Missing',
      'mark.other': 'Other',
      'tone.error': 'Error',
      'tone.warn': 'Needs work',
      'tone.info': 'Info',
      'tone.idle': 'Other',
      'detail.templateMissing': 'Template file moved or deleted, point at it again',
    }

    const CSS = `
.ff-root{
  --ff-radius:12px;--ff-radius-sm:8px;
  --ff-border:1px solid var(--dsw-alias-border-l1);
  --ff-border-strong:1px solid var(--dsw-alias-border-l2);
  --ff-surface:var(--dsw-alias-bg-layer-1);
  --ff-surface-2:var(--dsw-alias-bg-layer-2);
  --ff-tint-brand:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);
  --ff-tint-brand-strong:color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);
  --ff-tint-error:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent);
  --ff-tint-warn:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent);
  --ff-tint-success:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent);
  /* One type scale instead of ad-hoc pixel values. */
  --ff-fs-xs:12px;--ff-fs-sm:13px;--ff-fs-md:14px;--ff-fs-lg:15px;--ff-fs-xl:17px;
  --ff-control-h:36px;--ff-control-h-sm:30px;
  --ff-ring:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 28%,transparent);
  position:relative;height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden;
  color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font:inherit;font-size:var(--ff-fs-lg);line-height:1.6;
}
.ff-root *{box-sizing:border-box}
.ff-header{flex:0 0 auto;display:flex;flex-direction:column;gap:10px;padding:18px 24px 0;border-bottom:var(--ff-border);background:var(--dsw-alias-bg-base)}
.ff-headrow{display:flex;align-items:flex-start;gap:12px;min-width:0}
.ff-logo{flex:0 0 auto;width:38px;height:38px;border-radius:11px;display:grid;place-items:center;background:var(--ff-tint-brand);color:var(--dsw-alias-brand-primary)}
.ff-headtext{flex:1;min-width:0}
.ff-title{margin:0;font-size:21px;font-weight:650;line-height:1.35;letter-spacing:-0.01em}
.ff-sub{margin-top:2px;font-size:14px;color:var(--dsw-alias-label-secondary)}
.ff-headactions{display:flex;align-items:center;gap:8px;flex:0 0 auto;flex-wrap:wrap;justify-content:flex-end}
.ff-badges{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.ff-tabs{display:flex;gap:2px;overflow-x:auto;scrollbar-width:none}
.ff-tabs::-webkit-scrollbar{display:none}
.ff-tab{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:15px;font-weight:550;padding:10px 15px 12px;border-bottom:2px solid transparent;cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:7px;border-radius:8px 8px 0 0}
.ff-tab:hover{color:var(--dsw-alias-label-primary);background:var(--ff-surface-2)}
.ff-tab.is-active{color:var(--dsw-alias-brand-primary);border-bottom-color:var(--dsw-alias-brand-primary);font-weight:650;background:var(--ff-tint-brand)}
.ff-tab-count{font-size:12.5px;min-width:18px;padding:0 5px;border-radius:9px;background:var(--ff-surface-2);color:var(--dsw-alias-label-secondary);text-align:center}
.ff-content{flex:1;min-height:0;overflow:auto;padding:18px 24px 40px}
.ff-content-inner{max-width:1240px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
.ff-btn{appearance:none;font:inherit;font-size:14.5px;font-weight:550;line-height:1;display:inline-flex;align-items:center;justify-content:center;gap:7px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);padding:0 15px;min-height:var(--ff-control-h);cursor:pointer;white-space:nowrap;transition:background .12s ease,border-color .12s ease,box-shadow .12s ease,opacity .12s ease;color:var(--dsw-alias-label-primary)}
.ff-btn:focus-visible{outline:none;box-shadow:var(--ff-ring)}
.ff-btn:disabled{opacity:.5;cursor:not-allowed}
.ff-btn-primary{background:var(--dsw-alias-brand-primary);color:#fff;border-color:var(--dsw-alias-brand-primary);font-weight:600;box-shadow:0 1px 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,transparent)}
.ff-btn-primary:hover:not(:disabled){filter:brightness(1.08)}
.ff-btn-soft{background:var(--ff-surface-2);border-color:var(--dsw-alias-border-l2)}
.ff-btn-soft:hover:not(:disabled){background:var(--ff-tint-brand)}
.ff-btn-ghost{background:transparent;color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l1)}
.ff-btn-ghost:hover:not(:disabled){background:var(--ff-surface-2);color:var(--dsw-alias-label-primary)}
.ff-btn-danger{background:transparent;color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-border-l1)}
.ff-btn-danger:hover:not(:disabled){background:var(--ff-tint-error)}
.ff-btn-sm{min-height:var(--ff-control-h-sm);padding:0 11px;font-size:13.5px;border-radius:7px;gap:5px}
.ff-btn-lg{min-height:42px;padding:0 20px;font-size:16px;border-radius:10px}
.ff-badge{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:550;line-height:1.45;padding:2px 9px;border-radius:999px;background:var(--ff-surface-2);color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);white-space:nowrap}
.ff-badge-brand{background:var(--ff-tint-brand);color:var(--dsw-alias-brand-primary)}
.ff-badge-success{background:var(--ff-tint-success);color:var(--dsw-alias-state-success-primary)}
.ff-badge-warn{background:var(--ff-tint-warn);color:var(--dsw-alias-state-warn-primary)}
.ff-badge-error{background:var(--ff-tint-error);color:var(--dsw-alias-state-error-primary)}
.ff-badge-idle{background:var(--ff-surface-2);color:var(--dsw-alias-label-secondary)}
.ff-badge-action{appearance:none;font:inherit;font-size:13px;line-height:1.4;padding:2px 7px;border-radius:999px;cursor:pointer;border:1px solid transparent;display:inline-flex;align-items:center;gap:4px}
.ff-badge-action:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ff-privacy-list{margin:0;padding-left:18px;font-size:13.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.ff-privacy-list li{margin:2px 0}
.ff-card{background:var(--ff-surface);border:var(--ff-border-strong);border-radius:var(--ff-radius);padding:16px}
.ff-card-head{display:flex;align-items:flex-start;gap:10px;justify-content:space-between;margin-bottom:10px}
.ff-card-title{margin:0;font-size:15.5px;font-weight:650;display:flex;align-items:center;gap:8px}
.ff-card-desc{margin-top:2px;font-size:13.5px;color:var(--dsw-alias-label-secondary)}
.ff-section-title{font-size:15px;font-weight:650;margin:0 0 10px;display:flex;align-items:center;gap:8px}
.ff-section-title::before{content:"";width:3px;height:15px;border-radius:2px;background:var(--dsw-alias-brand-primary);flex:0 0 auto}
.ff-muted{color:var(--dsw-alias-label-secondary)}
.ff-mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:13px}
.ff-small{font-size:13px}
.ff-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ff-spacer{flex:1}
.ff-grid{display:grid;gap:12px}
.ff-grid-2{grid-template-columns:1fr 1fr}
.ff-field{display:flex;flex-direction:column;gap:5px}
.ff-label{font-size:13.5px;font-weight:550;color:var(--dsw-alias-label-secondary)}
.ff-input,.ff-select,.ff-textarea{width:100%;font:inherit;font-size:14.5px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:var(--ff-border-strong);border-radius:9px;padding:9px 11px;outline:none;min-height:var(--ff-control-h)}
.ff-textarea{resize:vertical;line-height:1.55;min-height:80px}
.ff-input:focus,.ff-select:focus,.ff-textarea:focus{border-color:var(--dsw-alias-brand-primary);box-shadow:var(--ff-ring)}
.ff-check{display:inline-flex;align-items:center;gap:6px;font-size:14px;cursor:pointer;white-space:nowrap}
.ff-check input{accent-color:var(--dsw-alias-brand-primary);width:14px;height:14px}
.ff-hint{font-size:13px;color:var(--dsw-alias-label-secondary);line-height:1.5}
.ff-empty{border:1px dashed var(--dsw-alias-border-l2);border-radius:var(--ff-radius);padding:28px 20px;text-align:center;color:var(--dsw-alias-label-secondary);background:var(--ff-surface)}
.ff-empty strong{display:block;color:var(--dsw-alias-label-primary);font-size:15px;margin-bottom:4px}
.ff-empty .ff-btn{margin-top:12px}
.ff-icon{display:block;flex:0 0 auto}
.ff-spin{width:14px;height:14px;border:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,transparent);border-top-color:var(--dsw-alias-brand-primary);border-radius:50%;animation:ff-spin .8s linear infinite;display:inline-block;vertical-align:-2px}
@keyframes ff-spin{to{transform:rotate(360deg)}}
.ff-task-layout{display:grid;grid-template-columns:300px minmax(0,1fr);gap:16px;align-items:start}
.ff-task-list{display:flex;flex-direction:column;gap:6px;position:sticky;top:0}
.ff-task-item{appearance:none;text-align:left;font:inherit;color:inherit;border:var(--ff-border);background:var(--ff-surface);border-radius:10px;padding:10px 11px;cursor:pointer;display:flex;flex-direction:column;gap:4px;transition:border-color .12s,background .12s}
.ff-task-item:hover{background:var(--ff-surface-2)}
.ff-task-item.is-active{border-color:var(--dsw-alias-brand-primary);background:var(--ff-tint-brand)}
.ff-task-name{font-size:14.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ff-task-meta{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:13px;color:var(--dsw-alias-label-secondary)}
.ff-task-detail{display:flex;flex-direction:column;gap:14px;min-width:0}
.ff-detail-head{display:flex;align-items:flex-start;gap:12px;justify-content:space-between}
.ff-detail-title{margin:0;font-size:20px;font-weight:650;line-height:1.35}
.ff-anchor-nav{display:flex;gap:6px;align-items:center;flex-wrap:wrap;border-bottom:var(--ff-border);padding-bottom:8px}
.ff-anchor{appearance:none;font:inherit;font-size:14px;display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:8px;border:var(--ff-border);background:var(--ff-surface);color:var(--dsw-alias-label-secondary);cursor:pointer}
.ff-anchor:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.ff-anchor.is-active{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);background:var(--ff-tint-brand);font-weight:600}
.ff-anchor-target{scroll-margin-top:8px;height:0}
.ff-step{display:flex;flex-direction:column;gap:10px}
.ff-step-head{display:flex;align-items:flex-start;gap:10px}
.ff-step-index{flex:0 0 auto;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:var(--ff-tint-brand);color:var(--dsw-alias-brand-primary);font-size:13px;font-weight:700}
.ff-step-index.is-done{background:var(--ff-tint-success);color:var(--dsw-alias-state-success-primary)}
.ff-step-title{font-size:15px;font-weight:650;margin:0}
.ff-step-desc{font-size:13px;color:var(--dsw-alias-label-secondary);margin-top:1px}
.ff-chip-list{display:flex;flex-wrap:wrap;gap:6px}
.ff-chip{display:inline-flex;align-items:center;gap:5px;font-size:13.5px;border:var(--ff-border-strong);border-radius:999px;padding:4px 10px;background:var(--ff-surface-2)}
.ff-chip.is-primary{border-color:var(--dsw-alias-brand-primary);background:var(--ff-tint-brand)}
.ff-chip button{border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:0;display:inline-flex}
.ff-chip button:hover{color:var(--dsw-alias-state-error-primary)}
.ff-material{display:flex;flex-direction:column;gap:6px;padding:9px 10px;border:var(--ff-border);border-radius:10px;background:var(--ff-surface-2)}
.ff-material-head{display:flex;align-items:flex-start;gap:8px}
.ff-material-name{font-size:14px;font-weight:550;word-break:break-word;min-width:0}
.ff-material-meta{font-size:13px;color:var(--dsw-alias-label-secondary)}
.ff-material-body{font-size:13px;color:var(--dsw-alias-label-secondary);line-height:1.55;white-space:pre-wrap;max-height:86px;overflow:hidden}
.ff-material-actions{display:flex;gap:4px;flex-wrap:wrap}
.ff-note{font-size:13.5px;color:var(--dsw-alias-label-secondary);background:var(--ff-surface-2);border-radius:8px;padding:8px 10px;line-height:1.55}
.ff-note-warn{background:var(--ff-tint-warn);color:var(--dsw-alias-state-warn-primary)}
.ff-note-error{background:var(--ff-tint-error);color:var(--dsw-alias-state-error-primary)}
.ff-note-success{background:var(--ff-tint-success);color:var(--dsw-alias-state-success-primary)}
.ff-progress{height:6px;border-radius:99px;background:var(--ff-surface-2);overflow:hidden}
.ff-progress-bar{height:100%;background:var(--dsw-alias-brand-primary);border-radius:99px;transition:width .3s ease}
.ff-list{display:flex;flex-direction:column;gap:8px}
.ff-version{display:flex;flex-direction:column;gap:8px;border:var(--ff-border);border-radius:10px;padding:10px 12px;background:var(--ff-surface)}
.ff-version.is-current{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px var(--ff-tint-brand)}
.ff-version-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ff-version-title{font-size:14.5px;font-weight:650}
.ff-version-summary{font-size:13.5px;color:var(--dsw-alias-label-secondary);line-height:1.5}
.ff-file-links{display:flex;flex-wrap:wrap;gap:6px}
.ff-file-link{display:inline-flex;align-items:center;gap:5px;font-size:13px;border:var(--ff-border);border-radius:6px;padding:3px 7px;color:var(--dsw-alias-label-primary);text-decoration:none;background:var(--ff-surface-2)}
.ff-file-link:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.ff-review-grid{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(300px,1fr);gap:14px;align-items:start}
.ff-preview-wrap{position:relative;border:var(--ff-border);border-radius:10px;background:var(--dsw-alias-bg-base);overflow:hidden;min-height:380px;display:flex;flex-direction:column}
.ff-preview-stack{display:flex;flex-direction:column;flex:1;min-height:0}
.ff-preview-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-bottom:var(--ff-border);background:var(--ff-surface-2);position:sticky;top:0;z-index:2}
.ff-preview-body{padding:18px 20px;overflow:auto;line-height:1.65;flex:1;min-height:0}
.ff-preview-doc{max-width:820px;margin:0 auto;font-family:"宋体",SimSun,serif;font-size:15px;line-height:1.75;color:var(--dsw-alias-label-primary)}
.ff-preview-doc .ff-p-title{font-family:"黑体",SimHei,sans-serif;font-size:22px;font-weight:700;text-align:center;margin:4px 0 16px;line-height:1.4}
.ff-preview-doc .ff-p-h1{font-family:"黑体",SimHei,sans-serif;font-size:17px;font-weight:700;margin:16px 0 8px;line-height:1.45}
.ff-preview-doc .ff-p-h2{font-family:"黑体",SimHei,sans-serif;font-size:15.5px;font-weight:700;margin:12px 0 6px;line-height:1.45}
.ff-preview-doc .ff-p-h3{font-family:"黑体",SimHei,sans-serif;font-size:14.5px;font-weight:700;margin:10px 0 5px}
.ff-preview-doc .ff-p-p{margin:0 0 8px;text-indent:2em;white-space:pre-wrap;word-break:break-word}
.ff-preview-doc .ff-p-quote{margin:6px 1.5em;padding-left:10px;border-left:3px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.ff-preview-doc .ff-p-note{font-size:13px;color:var(--dsw-alias-label-secondary);text-indent:0;margin:0 0 8px}
.ff-preview-doc .ff-p-empty{height:6px}
.ff-preview-doc .ff-page-break{border-top:1px dashed var(--dsw-alias-border-l2);margin:18px 0;text-align:center;font-size:12px;color:var(--dsw-alias-label-secondary)}
.ff-preview-doc table{width:100%;border-collapse:collapse;margin:8px 0 12px;font-size:13px}
.ff-preview-doc th,.ff-preview-doc td{border:1px solid var(--dsw-alias-border-l2);padding:5px 6px;text-align:left;vertical-align:top;word-break:break-word}
.ff-preview-doc th{background:var(--ff-surface-2);font-weight:650;text-align:center}
.ff-block{position:relative;border-radius:3px}
.ff-block:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 5%,transparent)}
.ff-hl{border-radius:2px;cursor:pointer;padding:0 1px;box-decoration-break:clone}
.ff-hl-error{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 24%,transparent);text-decoration:underline;text-decoration-color:var(--dsw-alias-state-error-primary)}
.ff-hl-warn{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 26%,transparent);text-decoration:underline;text-decoration-color:var(--dsw-alias-state-warn-primary)}
.ff-hl-info{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 20%,transparent);text-decoration:underline;text-decoration-color:var(--dsw-alias-brand-primary)}
.ff-hl-idle{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 18%,transparent)}
.ff-hl.is-selected{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ff-markbar{position:fixed;z-index:60;transform:translate(-50%,-100%);width:290px;background:var(--dsw-alias-bg-overlay);border:var(--ff-border-strong);border-radius:10px;box-shadow:0 12px 32px color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent);padding:10px;display:flex;flex-direction:column;gap:8px}
.ff-markbar-title{font-size:13.5px;font-weight:650}
.ff-markbar-quote{font-size:13px;color:var(--dsw-alias-label-secondary);max-height:52px;overflow:hidden;line-height:1.45;border-left:2px solid var(--dsw-alias-border-l2);padding-left:6px;white-space:pre-wrap}
.ff-markbar-cats{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.ff-markbar-cat{appearance:none;font:inherit;font-size:13px;text-align:left;border:var(--ff-border);background:var(--ff-surface);color:var(--dsw-alias-label-primary);border-radius:6px;padding:4px 6px;cursor:pointer;display:flex;align-items:center;gap:5px}
.ff-markbar-cat:hover{border-color:var(--dsw-alias-brand-primary)}
.ff-markbar-cat.is-active{border-color:var(--dsw-alias-brand-primary);background:var(--ff-tint-brand)}
.ff-markbar-row{display:flex;gap:6px;justify-content:flex-end}
.ff-mark-card{border:var(--ff-border);border-radius:9px;padding:8px 9px;background:var(--ff-surface);display:flex;flex-direction:column;gap:5px}
.ff-mark-card.is-selected{border-color:var(--dsw-alias-brand-primary)}
.ff-mark-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.ff-mark-quote{font-size:13px;line-height:1.5;background:var(--ff-surface-2);border-radius:5px;padding:4px 6px;white-space:pre-wrap;word-break:break-word;max-height:96px;overflow:hidden}
.ff-mark-note{font-size:13px;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;word-break:break-word}
.ff-mark-actions{display:flex;gap:4px;flex-wrap:wrap}
.ff-marks-panel{display:flex;flex-direction:column;gap:8px;position:sticky;top:0;max-height:760px}
.ff-marks-list{overflow:auto;padding-right:2px;display:flex;flex-direction:column;gap:7px}
.ff-sheet-tabs{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.ff-sheet-tab{display:inline-flex;align-items:center;gap:5px;font-size:13px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;padding:4px 10px;background:var(--ff-surface-2);cursor:pointer;color:var(--dsw-alias-label-secondary);font-weight:550}
.ff-sheet-tab:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-brand-primary)}
.ff-sheet-tab.is-active{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);background:var(--ff-tint-brand);font-weight:650}
.ff-sheet-label{display:flex;align-items:baseline;gap:4px;margin:2px 0 8px;font-size:13px;font-weight:650;color:var(--dsw-alias-label-primary)}
/* A preview grid has to look like a spreadsheet: every cell framed, header shaded,
   and numbers right-aligned so a row cannot be misread. */
.ff-preview-doc table.ff-grid{border-collapse:collapse;width:auto;min-width:100%;margin:0 0 4px;font-size:13px;font-variant-numeric:tabular-nums}
.ff-preview-doc table.ff-grid th,.ff-preview-doc table.ff-grid td{border:1px solid var(--dsw-alias-border-l2);padding:6px 9px;text-align:left;vertical-align:top;word-break:break-word;min-width:72px}
.ff-preview-doc table.ff-grid th{background:var(--ff-surface-2);font-weight:650;text-align:center}
.ff-preview-doc table.ff-grid td:only-child{min-width:180px}
.ff-preview-doc table.ff-grid tr:hover td{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 4%,transparent)}
.ff-picker-toolbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-bottom:6px;border-bottom:var(--ff-border)}
.ff-picker-path{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.ff-picker-list{max-height:300px;overflow:auto;display:flex;flex-direction:column;gap:2px;padding:4px 0}
.ff-picker-row{appearance:none;font:inherit;font-size:14px;display:flex;align-items:center;gap:8px;text-align:left;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-primary);border-radius:6px;padding:6px 8px;cursor:pointer}
.ff-picker-row:hover{background:var(--ff-surface-2)}
.ff-picker-row.is-selected{border-color:var(--dsw-alias-brand-primary);background:var(--ff-tint-brand)}
.ff-picker-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ff-picker-meta{font-size:13px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.ff-picker-manual{display:flex;flex-direction:column;gap:5px;padding-top:6px;border-top:var(--ff-border)}
.ff-split{flex:1;min-height:0;display:flex;align-items:stretch;overflow:hidden}
.ff-split-main{flex:1;min-width:0;display:flex;flex-direction:column;min-height:0}
.ff-splitter{flex:0 0 6px;cursor:col-resize;background:transparent;border-left:1px solid var(--dsw-alias-border-l1);transition:background .12s ease}
.ff-splitter:hover{background:var(--ff-tint-brand-strong)}
.ff-split-pane{flex:0 0 auto;min-width:280px;max-width:66%;display:flex;flex-direction:column;min-height:0;background:var(--ff-surface);border-left:1px solid var(--dsw-alias-border-l1)}
.ff-pane{display:flex;flex-direction:column;height:100%;min-height:0}
.ff-pane-head{flex:0 0 auto;display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:var(--ff-border)}
.ff-pane-title{font-size:14.5px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ff-pane-sub{font-size:13px;color:var(--dsw-alias-label-secondary);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ff-pane-body{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column}
.ff-pane-body>.ff-preview-stack>.ff-preview-wrap{border:0;border-radius:0;flex:1}
.ff-timeline{flex:0 0 auto;display:flex;align-items:center;gap:4px;padding:8px 12px;overflow-x:auto;border-bottom:var(--ff-border);background:var(--ff-surface-2)}
.ff-timeline.is-empty{justify-content:center}
.ff-tl-item{display:flex;align-items:center;gap:4px;flex:0 0 auto}
.ff-tl-seg{display:inline-block;width:16px;height:2px;background:var(--dsw-alias-border-l2)}
.ff-tl-dot{appearance:none;font:inherit;display:flex;flex-direction:column;align-items:center;gap:1px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);border-radius:9px;padding:4px 10px 3px;cursor:pointer;white-space:nowrap;min-width:78px}
.ff-tl-dot:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);background:var(--ff-surface-2)}
.ff-tl-dot:focus-visible{outline:none;box-shadow:var(--ff-ring)}
.ff-tl-dot.is-viewing{border-color:var(--dsw-alias-brand-primary);background:var(--ff-tint-brand);color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px var(--ff-tint-brand-strong)}
.ff-tl-dot.is-tip .ff-tl-seq{font-weight:700}
.ff-tl-dot.is-busy{opacity:.6}
.ff-tl-seq{font-size:12.5px;font-weight:600;display:inline-flex;align-items:center;gap:3px}
.ff-tl-tip{font-size:11.5px;font-weight:600;line-height:1.2;padding:0 3px;border-radius:4px;background:var(--ff-tint-success);color:var(--dsw-alias-state-success-primary)}
.ff-tl-time{font-size:12px;line-height:1.3;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.ff-tl-seq{font-variant-numeric:tabular-nums}
.ff-tl-mark{font-size:12px;background:var(--ff-tint-warn);color:var(--dsw-alias-state-warn-primary);border-radius:999px;padding:0 4px}
.ff-tl-fork{appearance:none;font:inherit;font-size:12px;display:inline-flex;align-items:center;gap:2px;margin-left:-2px;border:1px solid var(--dsw-alias-state-warn-primary);background:var(--ff-tint-warn);color:var(--dsw-alias-state-warn-primary);border-radius:6px;padding:2px 5px;cursor:pointer}
.ff-tl-fork.is-stale{opacity:.75}
.ff-branch-section{display:flex;flex-direction:column;gap:3px}
.ff-branch-label{font-size:13px;font-weight:600;color:var(--dsw-alias-label-secondary);display:flex;align-items:center}
.ff-branch-items{display:flex;flex-wrap:wrap;gap:4px}
.ff-branch-intent{line-height:1.55;color:var(--dsw-alias-label-primary);max-height:88px;overflow:auto;white-space:pre-wrap}
.ff-branch-row{display:flex;flex-direction:column;gap:6px;border:var(--ff-border);background:var(--ff-surface);border-radius:9px;padding:10px 12px}
.ff-branch-row:hover{background:var(--ff-surface-2)}
.ff-branch-row.is-active{border-color:var(--dsw-alias-brand-primary);background:var(--ff-tint-brand)}
.ff-manager-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 10px;margin-bottom:8px;border:var(--ff-border);border-radius:8px;background:var(--ff-surface-2)}
.ff-manager-row.is-checked td{background:var(--ff-tint-brand)}
.ff-manager-row.is-archived td{opacity:.72}
.ff-manager-row.is-archived .ff-manager-row:hover td{opacity:1}
.ff-manager{margin-top:22px;padding-top:16px;border-top:1px solid var(--dsw-alias-border-l1)}
.ff-manager-row{cursor:pointer}
.ff-manager-row:hover td{background:var(--ff-surface-2)}
.ff-manager-row.is-selected td{background:var(--ff-tint-brand)}
.ff-recognize{display:grid;grid-template-columns:280px minmax(0,1fr);gap:14px;align-items:start}
.ff-recognize-list{display:flex;flex-direction:column;gap:6px}
.ff-recognize-detail{display:flex;flex-direction:column;gap:12px;min-width:0}
@media (max-width:1100px){
  .ff-recognize{grid-template-columns:1fr}
  .ff-split{flex-direction:column;overflow:auto}
  .ff-splitter{display:none}
  .ff-split-pane{width:100%!important;max-width:none;border-left:0;border-top:1px solid var(--dsw-alias-border-l1);min-height:320px}
}
.ff-tour{position:absolute;inset:0;z-index:60;display:block}
.ff-tour-dim{position:absolute;border-radius:10px;pointer-events:auto;box-shadow:0 0 0 9999px rgba(0,0,0,.55);border:2px solid var(--dsw-alias-brand-primary);transition:all .18s ease}
.ff-tour-dim.is-solid{inset:0;border:0;border-radius:0;box-shadow:none;background:rgba(0,0,0,.55)}
.ff-tour-callout{position:absolute;display:flex;flex-direction:column;gap:8px;padding:14px 15px 12px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-brand-primary);border-radius:12px;box-shadow:0 18px 48px color-mix(in srgb,var(--dsw-alias-label-primary) 28%,transparent);z-index:2}
.ff-tour-callout{max-height:calc(100% - 20px);overflow:auto;overscroll-behavior:contain}
.ff-tour-callout.is-centred{position:relative;width:min(420px,92%);margin:auto;top:auto;left:auto}
.ff-tour.is-docked .ff-tour-callout{position:absolute;left:10px;right:10px;bottom:10px;top:auto;width:auto;max-height:min(62%,320px)}
.ff-tour.is-sheet{display:block}
.ff-tour.is-sheet .ff-tour-callout{position:absolute;inset:10px;width:auto;height:auto;max-height:calc(100% - 20px)}
.ff-tour.is-sheet .ff-tour-callout{gap:6px;padding:12px 13px 10px}
.ff-tour.is-sheet .ff-tour-hint,.ff-tour.is-sheet .ff-tour-dots{display:none}
.ff-tour.is-sheet .ff-tour-title{font-size:14px}
.ff-tour.is-sheet .ff-tour-head,.ff-tour.is-docked .ff-tour-head{position:sticky;top:0;z-index:1;background:var(--dsw-alias-bg-overlay);padding-bottom:6px;margin:-2px 0 0}
.ff-tour-actions{position:sticky;bottom:0;z-index:1;background:var(--dsw-alias-bg-overlay);padding-top:6px}
.ff-tour-exit{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:var(--ff-surface-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;border-radius:7px;padding:2px 8px;cursor:pointer;white-space:nowrap}
.ff-tour-exit:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.ff-tour:has(.is-centred){display:flex;align-items:center;justify-content:center}
.ff-tour-head{display:flex;align-items:center;gap:8px}
.ff-tour-step{font-size:11.5px;font-weight:650;color:var(--dsw-alias-brand-primary);background:var(--ff-tint-brand);border-radius:999px;padding:1px 7px;font-variant-numeric:tabular-nums}
.ff-tour-title{font-size:15px;font-weight:650;flex:1;min-width:0}
.ff-tour-close{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:2px;border-radius:6px;display:inline-flex}
.ff-tour-close:hover{background:var(--ff-surface-2);color:var(--dsw-alias-label-primary)}
.ff-tour-art{margin:2px 0;padding:6px;border-radius:10px;background:var(--ff-surface-2);border:var(--ff-border);display:flex;justify-content:center}
.ff-tour-art svg{max-height:120px;width:auto;max-width:100%}
.ff-tour-line{margin:0;font-size:14px;line-height:1.6;color:var(--dsw-alias-label-primary)}
.ff-tour-hint{margin:0;font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.ff-tour-actions{display:flex;align-items:center;gap:6px;margin-top:2px}
.ff-tour-dots{display:flex;gap:5px;align-items:center;justify-content:center;padding:2px 0}
.ff-tour-dot{appearance:none;width:7px;height:7px;padding:0;border:0;border-radius:999px;background:var(--dsw-alias-border-l2);cursor:pointer}
.ff-tour-dot.is-done{background:var(--ff-tint-brand-strong)}
.ff-tour-dot.is-active{background:var(--dsw-alias-brand-primary);width:18px}
.ff-overlay{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.42);display:flex;align-items:center;justify-content:center;padding:24px}
.ff-modal{width:min(680px,94vw);max-height:88vh;background:var(--dsw-alias-bg-overlay);border:var(--ff-border-strong);border-radius:14px;box-shadow:0 24px 64px color-mix(in srgb,var(--dsw-alias-label-primary) 24%,transparent);display:flex;flex-direction:column;overflow:hidden}
.ff-modal.is-wide{width:min(960px,96vw)}
.ff-modal.is-narrow{width:min(460px,94vw)}
.ff-modal-head{display:flex;align-items:flex-start;gap:10px;padding:16px 18px 10px;border-bottom:var(--ff-border)}
.ff-modal-title{margin:0;font-size:16px;font-weight:650}
.ff-modal-sub{font-size:13.5px;color:var(--dsw-alias-label-secondary);margin-top:2px;line-height:1.5}
.ff-modal-body{padding:14px 18px;overflow:auto;display:flex;flex-direction:column;gap:12px}
.ff-modal-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:10px 18px 14px;border-top:var(--ff-border)}
.ff-modal-close{margin-left:auto}
.ff-toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:90;background:var(--dsw-alias-bg-overlay);border:var(--ff-border-strong);border-radius:9px;padding:9px 14px;font-size:14px;box-shadow:0 10px 28px color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent);max-width:min(680px,90vw)}
.ff-toast.is-error{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.ff-table{width:100%;border-collapse:collapse;font-size:14px}
.ff-table th,.ff-table td{border-bottom:var(--ff-border);padding:11px 10px;text-align:left;vertical-align:top}
.ff-table th{font-size:13px;color:var(--dsw-alias-label-secondary);font-weight:600;background:var(--ff-surface-2);letter-spacing:.02em}
.ff-template-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}
.ff-template-card{display:flex;flex-direction:column;gap:7px;border:var(--ff-border);border-radius:10px;padding:12px;background:var(--ff-surface)}
.ff-template-name{font-size:14.5px;font-weight:650;word-break:break-word}
.ff-template-meta{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:13px;color:var(--dsw-alias-label-secondary)}
.ff-profile-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px}
.ff-profile-card{display:flex;flex-direction:column;gap:7px;border:var(--ff-border);border-radius:10px;padding:12px;background:var(--ff-surface)}
.ff-profile-name{font-size:15px;font-weight:650}
.ff-skill-card{display:flex;flex-direction:column;gap:7px;border:var(--ff-border);border-radius:10px;padding:12px;background:var(--ff-surface)}
.ff-section-head{display:flex;align-items:center;gap:8px;justify-content:space-between;margin-bottom:8px}
.ff-section-head h2{margin:0;font-size:16px;font-weight:650}
.ff-details{border:var(--ff-border);border-radius:10px;padding:8px 10px;background:var(--ff-surface)}
.ff-details summary{cursor:pointer;font-size:13.5px;color:var(--dsw-alias-label-secondary);user-select:none}
.ff-details[open] summary{margin-bottom:8px}
.ff-pre{white-space:pre-wrap;word-break:break-word;font-size:13.5px;line-height:1.6;background:var(--ff-surface-2);border-radius:8px;padding:10px;max-height:320px;overflow:auto;margin:0}
.ff-kv{display:grid;grid-template-columns:120px minmax(0,1fr);gap:6px 10px;font-size:13.5px}
.ff-kv dt{color:var(--dsw-alias-label-secondary)}
.ff-kv dd{margin:0;word-break:break-word}
.ff-sticky-save{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
/* The page is a main-column panel, so layout adapts to its own width, not the viewport. */
.ff-content-inner{container-type:inline-size}
@container (max-width:900px){
  .ff-task-layout{grid-template-columns:1fr}
  .ff-task-list{position:static;flex-direction:row;overflow-x:auto;padding-bottom:2px}
  .ff-task-item{min-width:220px}
  .ff-review-grid{grid-template-columns:1fr}
  .ff-marks-panel{position:static;max-height:none}
  .ff-grid-2{grid-template-columns:1fr}
}
@media (max-width:1060px){
  .ff-task-layout{grid-template-columns:1fr}
  .ff-task-list{position:static;flex-direction:row;overflow-x:auto;padding-bottom:2px}
  .ff-task-item{min-width:220px}
  .ff-review-grid{grid-template-columns:1fr}
  .ff-marks-panel{position:static;max-height:none}
}
@media (max-width:720px){
  .ff-content{padding:14px}
  .ff-header{padding:14px 14px 0}
  .ff-grid-2{grid-template-columns:1fr}
  .ff-kv{grid-template-columns:1fr}
}
`

    // ------------------------------------------------------------- utilities

    function fill(text, params) {
      let value = String(text ?? '')
      for (const [key, replacement] of Object.entries(params ?? {})) {
        value = value.split(`{${key}}`).join(String(replacement))
      }
      return value
    }

    function formatBytes(bytes) {
      const value = Number(bytes)
      if (!Number.isFinite(value) || value <= 0) return '0 B'
      if (value < 1024) return `${value} B`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
      return `${(value / 1024 / 1024).toFixed(1)} MB`
    }

    function formatTime(value) {
      if (typeof value !== 'string' || value === '') return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return value
      return date.toLocaleString(undefined, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    }

    async function requestJson(url, options) {
      const response = await fetch(url, { cache: 'no-store', ...options })
      let body = null
      try { body = await response.json() } catch { body = null }
      if (!response.ok || body?.ok === false) {
        throw new Error(body?.error ?? `请求失败（HTTP ${response.status}）`)
      }
      return body
    }

    function callAction(type, payload) {
      return requestJson(`${API}/action`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type, payload: payload ?? {} }),
      })
    }

    function fetchState(taskId) {
      return requestJson(`${API}/state${taskId ? `?taskId=${encodeURIComponent(taskId)}` : ''}`)
    }

    function fileUrl(fileId, inline) {
      return `${API}/file/${encodeURIComponent(fileId)}${inline ? '?inline=1' : ''}`
    }

    // Open-modal stack: only the topmost dialog answers Escape, so a dialog
    // opened from another dialog (a profile editor over task creation) does not
    // discard the outer form.
    let modalStack = []

    // Shared chrome (the dialog close button) needs translated text but is not
    // handed `t` by every caller; `apply` points this at the locale binding.
    let translate = (key) => String(key)


    const TONES = {
      'info-error': 'error',
      'needs-work': 'warn',
      'delete': 'error',
      'format': 'warn',
      'table': 'warn',
      'image': 'warn',
      'missing': 'info',
      'other': 'idle',
    }

    function categoryTone(category) {
      return TONES[category] ?? 'idle'
    }

    function formatKindLabel(kind, t) {
      if (kind === 'docx') return t('templates.kindDocx')
      if (kind === 'xlsx') return t('templates.kindXlsx')
      return t('templates.kindOther')
    }

    function useEscape(enabled, handler) {
      const handlerRef = useRef(handler)
      handlerRef.current = handler
      useEffect(() => {
        if (!enabled) return undefined
        const token = {}
        modalStack.push(token)
        const listener = (event) => {
          if (event.key !== 'Escape') return
          if (modalStack[modalStack.length - 1] !== token) return
          event.stopPropagation()
          handlerRef.current()
        }
        document.addEventListener('keydown', listener, true)
        return () => {
          document.removeEventListener('keydown', listener, true)
          modalStack = modalStack.filter(item => item !== token)
        }
      }, [enabled])
    }

    // ---------------------------------------------------------------- icons

    function Icon({ name, size = 16 }) {
      const common = {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        className: 'ff-icon',
        'aria-hidden': true,
      }
      switch (name) {
        case 'logo':
          return h('svg', common,
            h('path', { d: 'M6 3.5h8.2L19 8.3V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z' }),
            h('path', { d: 'M14 3.5V8.5H19' }),
            h('path', { d: 'M8 12h6M8 15.2h4M8 8.7h2' }))
        case 'refresh':
          return h('svg', common, h('path', { d: 'M20 11a8 8 0 1 0-2.3 5.7' }), h('path', { d: 'M20 4.5V11h-6.2' }))
        case 'plus':
          return h('svg', common, h('path', { d: 'M12 5v14M5 12h14' }))
        case 'upload':
          return h('svg', common, h('path', { d: 'M12 16V4' }), h('path', { d: 'm7.5 8.5 4.5-4.5 4.5 4.5' }), h('path', { d: 'M4.5 15.5V19a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3.5' }))
        case 'download':
          return h('svg', common, h('path', { d: 'M12 4v12' }), h('path', { d: 'm7.5 11.5 4.5 4.5 4.5-4.5' }), h('path', { d: 'M4.5 15.5V19a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3.5' }))
        case 'trash':
          return h('svg', common, h('path', { d: 'M4.5 6.5h15' }), h('path', { d: 'M9.5 6.5V4.8a.8.8 0 0 1 .8-.8h3.4a.8.8 0 0 1 .8.8v1.7' }), h('path', { d: 'M6.5 6.5 7.4 20a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9l.9-13.5' }), h('path', { d: 'M10 10.5v6M14 10.5v6' }))
        case 'edit':
          return h('svg', common, h('path', { d: 'M4.5 19.5h4l10-10a2.1 2.1 0 0 0-3-3l-10 10v3Z' }), h('path', { d: 'm13.8 7.2 3 3' }))
        case 'check':
          return h('svg', common, h('path', { d: 'm5 12.5 4.5 4.5L19 7' }))
        case 'close':
          return h('svg', common, h('path', { d: 'M6 6l12 12M18 6 6 18' }))
        case 'file':
          return h('svg', common, h('path', { d: 'M6 3.5h8.2L19 8.3V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z' }), h('path', { d: 'M14 3.5V8.5H19' }), h('path', { d: 'M8.5 13h7M8.5 16h5' }))
        case 'folder':
          return h('svg', common, h('path', { d: 'M3.5 7.5a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-14a1 1 0 0 1-1-1V7.5Z' }))
        case 'sparkles':
          return h('svg', common, h('path', { d: 'M12 4.5 13.4 8l3.6 1.4L13.4 11 12 14.5 10.6 11 7 9.4 10.6 8 12 4.5Z' }), h('path', { d: 'M18.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z' }), h('path', { d: 'M5 15.5l.6 1.5 1.4.6-1.4.6L5 20l-.6-1.8L3 17.6l1.4-.6L5 15.5Z' }))
        case 'settings':
          return h('svg', common, h('circle', { cx: 12, cy: 12, r: 3 }), h('path', { d: 'M19.3 13.4a7.7 7.7 0 0 0 0-2.8l2-1.5-2-3.4-2.3 1a7.7 7.7 0 0 0-2.4-1.4L14.2 3h-4.4l-.4 2.3a7.7 7.7 0 0 0-2.4 1.4l-2.3-1-2 3.4 2 1.5a7.7 7.7 0 0 0 0 2.8l-2 1.5 2 3.4 2.3-1a7.7 7.7 0 0 0 2.4 1.4l.4 2.3h4.4l.4-2.3a7.7 7.7 0 0 0 2.4-1.4l2.3 1 2-3.4-2-1.5Z' }))
        case 'warning':
          return h('svg', common, h('path', { d: 'M12 4 21 19.5H3L12 4Z' }), h('path', { d: 'M12 9.5v4.5' }), h('circle', { cx: 12, cy: 16.8, r: 0.8, fill: 'currentColor', stroke: 'none' }))
        case 'star':
          return h('svg', { ...common, fill: 'currentColor', stroke: 'none' }, h('path', { d: 'm12 3.6 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.6-5 2.6.9-5.6-4-4 5.6-.8L12 3.6Z' }))
        case 'chevronRight':
          return h('svg', common, h('path', { d: 'm9.5 6 6 6-6 6' }))
        case 'chevronDown':
          return h('svg', common, h('path', { d: 'm6 9.5 6 6 6-6' }))
        case 'copy':
          return h('svg', common, h('rect', { x: 8.5, y: 8.5, width: 11.5, height: 11.5, rx: 2 }), h('path', { d: 'M15.5 8.5v-3a1 1 0 0 0-1-1h-10a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3' }))
        case 'eye':
          return h('svg', common, h('path', { d: 'M2.8 12S6.3 5.8 12 5.8 21.2 12 21.2 12 17.7 18.2 12 18.2 2.8 12 2.8 12Z' }), h('circle', { cx: 12, cy: 12, r: 2.8 }))
        case 'search':
          return h('svg', common, h('circle', { cx: 11, cy: 11, r: 6.5 }), h('path', { d: 'm16 16 4.5 4.5' }))
        case 'clock':
          return h('svg', common, h('circle', { cx: 12, cy: 12, r: 8 }), h('path', { d: 'M12 7.5V12l3 2' }))
        case 'arrowLeft':
          return h('svg', common, h('path', { d: 'M19 12H5' }), h('path', { d: 'm10.5 6.5-5.5 5.5 5.5 5.5' }))
        case 'layers':
          return h('svg', common, h('path', { d: 'm12 3.5 9 5-9 5-9-5 9-5Z' }), h('path', { d: 'm3 12.5 9 5 9-5' }), h('path', { d: 'm3 16.8 9 5 9-5' }))
        case 'book':
          return h('svg', common,
            h('path', { d: 'M4 5.2A1.7 1.7 0 0 1 5.7 3.5H11v17H5.7A1.7 1.7 0 0 1 4 18.8V5.2Z' }),
            h('path', { d: 'M20 5.2a1.7 1.7 0 0 0-1.7-1.7H13v17h5.3A1.7 1.7 0 0 0 20 18.8V5.2Z' }),
            h('path', { d: 'M7 7.5h1.5M7 11h1.5M15.5 7.5H17M15.5 11H17' }))
        default:
          return h('svg', common, h('circle', { cx: 12, cy: 12, r: 8 }))
      }
    }

    // ------------------------------------------------------------- primitives

    function Button({ variant = 'soft', size = 'md', icon, children, title, className: extraClass, ...rest }) {
      const className = ['ff-btn', `ff-btn-${variant}`, size === 'sm' ? 'ff-btn-sm' : size === 'lg' ? 'ff-btn-lg' : '', extraClass]
        .filter(Boolean).join(' ')
      return h('button', { type: 'button', className, title: title ?? (typeof children === 'string' ? children : undefined), ...rest },
        icon ? h(Icon, { name: icon, size: 14 }) : null,
        children)
    }

    function Badge({ tone = 'idle', children, title, onClick }) {
      if (typeof onClick !== 'function') {
        return h('span', { className: `ff-badge ff-badge-${tone}`, title }, children)
      }
      return h('button', {
        type: 'button',
        className: `ff-badge ff-badge-${tone} ff-badge-action`,
        title,
        'aria-label': typeof children === 'string' ? children : undefined,
        onClick,
      }, children)
    }

    function Spinner({ label }) {
      return h('span', { className: 'ff-row' }, h('span', { className: 'ff-spin' }), label ? h('span', { className: 'ff-small ff-muted' }, label) : null)
    }

    function Field({ label, hint, required, children }) {
      return h('label', { className: 'ff-field' },
        h('span', { className: 'ff-label' }, label, required ? h('span', { style: { color: 'var(--dsw-alias-state-error-primary)' } }, ' *') : null),
        children,
        hint ? h('span', { className: 'ff-hint' }, hint) : null)
    }

    function EmptyState({ title, body, action, icon = 'file' }) {
      return h('div', { className: 'ff-empty' },
        h('div', { style: { color: 'var(--dsw-alias-label-secondary)', display: 'flex', justifyContent: 'center', marginBottom: 8 } }, h(Icon, { name: icon, size: 26 })),
        h('strong', null, title),
        body ? h('div', { className: 'ff-hint' }, body) : null,
        action ?? null)
    }

    function Modal({ title, subtitle, onClose, children, footer, size = 'md' }) {
      useEscape(true, onClose)
      return h('div', { className: 'ff-overlay', onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() } },
        h('div', { className: `ff-modal${size === 'wide' ? ' is-wide' : size === 'narrow' ? ' is-narrow' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
          h('div', { className: 'ff-modal-head' },
            h('div', null,
              h('h2', { className: 'ff-modal-title' }, title),
              subtitle ? h('div', { className: 'ff-modal-sub' }, subtitle) : null),
            h(Button, { variant: 'ghost', size: 'sm', icon: 'close', onClick: onClose, title: translate('modal.closeLabel'), className: 'ff-modal-close', 'aria-label': translate('modal.closeLabel') })),
          h('div', { className: 'ff-modal-body' }, children),
          footer ? h('div', { className: 'ff-modal-foot' }, footer) : null))
    }

    function SectionHead({ title, count, actions }) {
      return h('div', { className: 'ff-section-head' },
        h('h2', null, title, count !== undefined && count !== null ? h('span', { className: 'ff-badge ff-badge-idle', style: { marginLeft: 8 } }, count) : null),
        actions ? h('div', { className: 'ff-row' }, actions) : null)
    }

    function ConfirmModal({ title, body, confirmText, danger, busy, onConfirm, onClose, t }) {
      return h(Modal, {
        title,
        onClose,
        size: 'narrow',
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, { key: 'ok', variant: danger ? 'danger' : 'primary', disabled: busy, onClick: onConfirm }, busy ? h(Spinner) : null, confirmText ?? t('app.confirm')),
        ],
      }, h('div', { className: 'ff-hint' }, body))
    }

    function Toast({ toast }) {
      if (toast === null) return null
      return h('div', { className: `ff-toast${toast.tone === 'error' ? ' is-error' : ''}`, role: 'status' }, toast.message)
    }

    /**
     * Illustrations for the tour. Each is a miniature of the real thing on a
     * 200×112 grid: shapes carry the meaning, so a step reads before the sentence
     * is finished. Only latin and digit labels appear inside, because a Chinese
     * label sized for one callout width overflows another.
     */
    function TourArt({ name, t }) {
      const frame = { viewBox: '0 0 200 112', width: '100%', height: 'auto', role: 'img', 'aria-label': t('tutorial.artLabel') }
      const brand = 'var(--dsw-alias-brand-primary)'
      const line = 'var(--dsw-alias-border-l2)'
      const soft = 'var(--ff-surface-2)'
      const tint = 'var(--ff-tint-brand)'
      const warn = 'var(--dsw-alias-state-warn-primary)'
      const warnTint = 'var(--ff-tint-warn)'
      const ok = 'var(--dsw-alias-state-success-primary)'
      const okTint = 'var(--ff-tint-success)'
      const paper = 'var(--dsw-alias-bg-base)'

      const body = h('rect', { x: 6, y: 6, width: 188, height: 100, rx: 9, fill: paper, stroke: line })
      const bar = (x1, x2, y, width = 2.2, color = line) =>
        h('path', { d: `M${x1} ${y}H${x2}`, stroke: color, strokeWidth: width, strokeLinecap: 'round' })
      const box = (left, top, width, height, options = {}) => h('rect', {
        x: left, y: top, width, height, rx: options.rx ?? 5,
        fill: options.fill ?? soft,
        stroke: options.stroke ?? line,
        ...(options.dash === undefined ? {} : { strokeDasharray: options.dash }),
        ...(options.sw === undefined ? {} : { strokeWidth: options.sw }),
      })
      const arrow = (x1, x2, y) => h('g', null,
        h('path', { d: `M${x1} ${y}H${x2 - 5}`, stroke: brand, strokeWidth: 1.6, strokeLinecap: 'round' }),
        h('path', { d: `m${x2 - 6} ${y - 3.4} 4 3.4-4 3.4`, stroke: brand, strokeWidth: 1.6, fill: 'none' }))
      const tag = (x, y, value, size = 7.5, color = brand) => h('text', {
        x, y, fontSize: size, fill: color, textAnchor: 'middle', dominantBaseline: 'middle',
      }, value)

      switch (name) {
        case 'flow':
          return h('svg', frame, body,
            box(16, 22, 52, 28, { rx: 6, fill: tint, stroke: brand }),
            box(74, 22, 52, 28, { rx: 6 }),
            box(132, 22, 52, 28, { rx: 6 }),
            arrow(68, 74, 36),
            arrow(126, 132, 36),
            h('path', { d: 'M100 50V62', stroke: line, strokeWidth: 1.6 }),
            box(58, 62, 84, 30, { rx: 7, fill: okTint, stroke: ok }),
            bar(72, 92, 77, 2.4, ok),
            bar(100, 128, 77, 2.4, ok))

        case 'profile':
          return h('svg', frame, body,
            h('circle', { cx: 42, cy: 38, r: 13, fill: tint, stroke: brand }),
            h('circle', { cx: 42, cy: 34, r: 4.6, fill: brand }),
            h('path', { d: 'M33.5 46c2.4-5.4 14.6-5.4 17 0', stroke: brand, strokeWidth: 1.7, fill: 'none' }),
            bar(62, 122, 28),
            bar(62, 112, 38),
            bar(62, 118, 48),
            box(16, 62, 168, 34, { rx: 7 }),
            bar(26, 96, 72, 2),
            bar(26, 82, 84, 2),
            box(108, 68, 64, 22, { rx: 11, fill: tint, stroke: brand }),
            bar(120, 160, 79, 2.4, brand))

        case 'task':
          return h('svg', frame, body,
            box(16, 18, 168, 22, { fill: tint, stroke: brand }),
            bar(26, 84, 29, 2.6, brand),
            box(16, 46, 80, 26),
            box(104, 46, 80, 26),
            bar(26, 72, 59, 2.2),
            bar(114, 156, 59, 2.2),
            bar(16, 184, 82),
            bar(16, 148, 92),
            bar(16, 116, 102))

        case 'template':
          return h('svg', frame, body,
            box(20, 16, 96, 80, { fill: paper }),
            bar(32, 104, 28),
            bar(32, 96, 38),
            box(32, 50, 40, 10, { rx: 3, fill: warnTint, stroke: warn, dash: '3 2.5' }),
            box(78, 50, 26, 10, { rx: 3, fill: warnTint, stroke: warn, dash: '3 2.5' }),
            box(32, 68, 72, 10, { rx: 3, fill: warnTint, stroke: warn, dash: '3 2.5' }),
            arrow(120, 140, 56),
            box(144, 28, 38, 56, { rx: 4, fill: tint, stroke: brand }),
            bar(151, 175, 40, 2, brand),
            bar(151, 175, 51, 2, brand),
            bar(151, 168, 62, 2, brand))

        case 'materials':
          return h('svg', frame, body,
            box(16, 22, 46, 60, { rx: 4 }),
            bar(24, 54, 34, 2),
            bar(24, 54, 44, 2),
            bar(24, 44, 54, 2),
            box(68, 22, 46, 60, { rx: 4 }),
            bar(76, 106, 34, 2),
            bar(76, 106, 44, 2),
            bar(76, 96, 54, 2),
            arrow(118, 136, 52),
            box(140, 36, 44, 32, { rx: 7, fill: tint, stroke: brand }),
            tag(162, 52, 'AI', 10))

        case 'generate':
          return h('svg', frame, body,
            box(18, 22, 92, 68),
            bar(30, 98, 36, 2),
            bar(30, 98, 48, 2),
            bar(30, 74, 60, 2),
            h('path', { d: 'M110 56h12', stroke: line, strokeWidth: 1.6 }),
            box(124, 40, 62, 32, { rx: 8, fill: brand, stroke: brand }),
            h('path', { d: 'm142 56 6 6 10-12', stroke: '#fff', strokeWidth: 2.4, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }))

        case 'split':
          return h('svg', frame, body,
            box(14, 18, 88, 76),
            bar(26, 90, 34, 2),
            bar(26, 90, 46, 2),
            bar(26, 74, 58, 2),
            h('path', { d: 'M108 18V94', stroke: brand, strokeWidth: 1.6, strokeDasharray: '3 3' }),
            box(114, 18, 72, 76, { fill: paper, stroke: brand }),
            box(120, 25, 60, 12, { rx: 3, fill: tint, stroke: tint }),
            bar(120, 180, 50, 2),
            bar(120, 180, 60, 2),
            bar(120, 160, 70, 2),
            bar(120, 172, 80, 2))

        case 'timeline':
          return h('svg', frame, body,
            h('path', { d: 'M28 44H148', stroke: line, strokeWidth: 1.6 }),
            box(28, 31, 34, 26, { fill: tint, stroke: brand }),
            box(68, 31, 34, 26, { fill: tint, stroke: brand }),
            box(108, 31, 34, 26, { fill: okTint, stroke: ok }),
            tag(45, 44, 'v1'),
            tag(85, 44, 'v2'),
            tag(125, 44, 'v3', 7.5, ok),
            h('circle', { cx: 85, cy: 57, r: 3, fill: warn }),
            h('path', { d: 'M85 60v8h41', stroke: warn, strokeWidth: 1.6, fill: 'none', strokeLinejoin: 'round' }),
            box(126, 60, 38, 24, { fill: warnTint, stroke: warn }),
            tag(145, 72, 'v4', 7.5, warn),
            h('circle', { cx: 168, cy: 36, r: 3.4, fill: ok }),
            bar(174, 182, 36, 2, ok))

        case 'review':
          return h('svg', frame, body,
            box(16, 20, 88, 72),
            bar(28, 92, 34, 2),
            box(28, 46, 56, 12, { rx: 3, fill: warnTint, stroke: warn }),
            bar(28, 92, 70, 2),
            bar(28, 76, 80, 2),
            arrow(108, 120, 56),
            box(124, 26, 62, 60, { fill: paper, stroke: brand }),
            box(130, 32, 50, 11, { rx: 3, fill: tint, stroke: tint }),
            bar(130, 180, 54, 2),
            bar(130, 180, 64, 2),
            bar(130, 162, 74, 2))

        case 'scan':
          return h('svg', frame, body,
            box(16, 20, 62, 72, { rx: 4 }),
            h('path', {
              d: 'M26 34h20M52 34h16M26 44h30M64 44h4M26 54h14M46 54h22M26 64h26M58 64h10M26 74h34',
              stroke: line, strokeWidth: 2, strokeLinecap: 'round',
            }),
            arrow(82, 100, 56),
            box(104, 20, 80, 72, { rx: 4, fill: paper, stroke: brand }),
            box(112, 30, 40, 11, { rx: 3, fill: tint, stroke: brand }),
            box(112, 50, 62, 11, { rx: 3, fill: tint, stroke: brand }),
            box(112, 70, 30, 11, { rx: 3, fill: tint, stroke: brand }))

        default:
          return h('svg', frame, body)
      }
    }

    /**
     * The tour, shot by shot. Each step has a one-line point, a miniature of what
     * it is talking about, and — when the real control is on screen — the anchor
     * to spotlight, so the tour points rather than explains.
     */
    function TUTORIAL_STEPS(t) {
      return [
        { id: 'flow', art: 'flow', spot: null, tab: null, actionLabel: '',
          title: t('tutorial.s1.title'), line: t('tutorial.s1.line'), hint: t('tutorial.s1.hint') },
        { id: 'profile', art: 'profile', spot: 'new-profile', tab: 'profiles', actionLabel: t('tutorial.goProfiles'),
          title: t('tutorial.s2.title'), line: t('tutorial.s2.line'), hint: t('tutorial.s2.hint') },
        { id: 'task', art: 'task', spot: 'new-task', tab: 'tasks', actionLabel: t('tutorial.goTasks'),
          title: t('tutorial.s3.title'), line: t('tutorial.s3.line'), hint: t('tutorial.s3.hint') },
        { id: 'template', art: 'template', spot: 'step-template', tab: 'tasks', actionLabel: t('tutorial.goTasks'),
          title: t('tutorial.s4.title'), line: t('tutorial.s4.line'), hint: t('tutorial.s4.hint') },
        { id: 'requirement', art: 'materials', spot: 'step-requirement', tab: 'tasks', actionLabel: t('tutorial.goTasks'),
          title: t('tutorial.s5.title'), line: t('tutorial.s5.line'), hint: t('tutorial.s5.hint') },
        { id: 'reference', art: 'materials', spot: 'step-reference', tab: 'tasks', actionLabel: t('tutorial.goTasks'),
          title: t('tutorial.s6.title'), line: t('tutorial.s6.line'), hint: t('tutorial.s6.hint') },
        { id: 'intent', art: 'materials', spot: 'step-intent', tab: 'tasks', actionLabel: t('tutorial.goTasks'),
          title: t('tutorial.s7.title'), line: t('tutorial.s7.line'), hint: t('tutorial.s7.hint') },
        { id: 'generate', art: 'generate', spot: 'step-generate', tab: 'tasks', actionLabel: t('tutorial.goTasks'),
          title: t('tutorial.s8.title'), line: t('tutorial.s8.line'), hint: t('tutorial.s8.hint') },
        { id: 'pane', art: 'split', spot: 'pane', tab: 'tasks', actionLabel: t('tutorial.goTasks'),
          title: t('tutorial.s9.title'), line: t('tutorial.s9.line'), hint: t('tutorial.s9.hint') },
        { id: 'timeline', art: 'timeline', spot: 'timeline', tab: 'tasks', actionLabel: t('tutorial.goTasks'),
          title: t('tutorial.s10.title'), line: t('tutorial.s10.line'), hint: t('tutorial.s10.hint') },
        { id: 'review', art: 'review', spot: null, tab: 'skills', actionLabel: t('tutorial.goSkills'),
          title: t('tutorial.s11.title'), line: t('tutorial.s11.line'), hint: t('tutorial.s11.hint') },
        { id: 'recognize', art: 'scan', spot: 'tab-recognize', tab: 'recognize', actionLabel: t('tutorial.goRecognize'),
          title: t('tutorial.s12.title'), line: t('tutorial.s12.line'), hint: t('tutorial.s12.hint') },
        { id: 'manager', art: 'task', spot: 'tab-manager', tab: 'manager', actionLabel: t('tutorial.goManager'),
          title: t('tutorial.s13.title'), line: t('tutorial.s13.line'), hint: t('tutorial.s13.hint') },
        { id: 'settings', art: 'split', spot: 'tab-settings', tab: 'settings', actionLabel: t('tutorial.goSettings'),
          title: t('tutorial.s14.title'), line: t('tutorial.s14.line'), hint: t('tutorial.s14.hint') },
      ]
    }

    /**
     * Coach-mark tour: dim the panel, cut a spotlight around the real control and
     * put one short sentence next to it. Steps without a visible target show an
     * illustration instead, so the tour is never a wall of text.
     */
    function TutorialModal({ t, activeTab, onGo, onClose }) {
      const steps = TUTORIAL_STEPS(t)
      const [index, setIndex] = useState(0)
      const [rect, setRect] = useState(null)
      const step = steps[Math.min(index, steps.length - 1)]
      const isLast = index === steps.length - 1
      const go = (next) => setIndex(Math.max(0, Math.min(steps.length - 1, next)))
      const panel = useRef(null)
      const calloutRef = useRef(null)
      const [cardHeight, setCardHeight] = useState(320)
      const [panelSize, setPanelSize] = useState({ width: 0, height: 0 })

      // Follow the target while the panel resizes or the content scrolls.
      useEffect(() => {
        let frame = 0
        let alive = true
        const measure = () => {
          if (!alive) return
          const root = document.querySelector('.ff-root')
          const target = step.spot === null ? null : document.querySelector(`[data-tour="${step.spot}"]`)
          if (root === null || target === null) { setRect(null); return }
          const base = root.getBoundingClientRect()
          setPanelSize({ width: base.width, height: base.height })
          const box = target.getBoundingClientRect()
          if (box.width === 0 || box.height === 0) { setRect(null); return }
          setRect({
            left: box.left - base.left,
            top: box.top - base.top,
            width: box.width,
            height: box.height,
          })
        }
        // The target may appear only after the tab renders; poll briefly.
        const tick = (count) => {
          measure()
          if (count > 0 && alive) frame = window.requestAnimationFrame(() => tick(count - 1))
        }
        tick(12)
        const measureCard = () => {
          const node = calloutRef.current
          if (node !== null && node.offsetHeight > 0) setCardHeight(node.offsetHeight)
        }
        // The panel can be resized without the window changing (splitter drag).
        const panelRoot = document.querySelector('.ff-root')
        let observer = null
        if (panelRoot !== null && typeof window.ResizeObserver === 'function') {
          observer = new window.ResizeObserver(() => { measure(); measureCard() })
          observer.observe(panelRoot)
        }
        measureCard()
        window.addEventListener('resize', measure)
        window.addEventListener('resize', measureCard)
        window.addEventListener('scroll', measure, true)
        return () => {
          alive = false
          if (frame !== 0) window.cancelAnimationFrame(frame)
          if (observer !== null) observer.disconnect()
          window.removeEventListener('resize', measure)
          window.removeEventListener('resize', measureCard)
          window.removeEventListener('scroll', measure, true)
        }
      }, [step.spot, activeTab, index])

      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
          if (event.key === 'ArrowRight') { event.preventDefault(); go(index + 1) }
          if (event.key === 'ArrowLeft') { event.preventDefault(); go(index - 1) }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [index, steps.length, onClose])

      const needsSwitch = step.tab !== null && step.tab !== activeTab
      const layout = tourLayout({
        rect,
        cardHeight,
        panelWidth: panelSize.width,
        panelHeight: panelSize.height,
      })
      const showArt = layout.mode === 'floating' || layout.mode === 'centred'
      const callout = h('div', {
        ref: calloutRef,
        className: `ff-tour-callout${layout.mode === 'centred' ? ' is-centred' : ''}`,
        style: layout.style ?? undefined,
      },
      h('div', { className: 'ff-tour-head' },
        h('span', { className: 'ff-tour-step' }, `${index + 1}/${steps.length}`),
        h('strong', { className: 'ff-tour-title' }, step.title),
        h('button', { type: 'button', className: 'ff-tour-exit', onClick: onClose }, t('tutorial.exit')),
        h('button', { type: 'button', className: 'ff-tour-close', onClick: onClose, 'aria-label': t('app.close') }, h(Icon, { name: 'close', size: 13 }))),
      showArt ? h('div', { className: 'ff-tour-art' }, h(TourArt, { name: step.art, t })) : null,
      h('p', { className: 'ff-tour-line' }, step.line),
      step.hint ? h('p', { className: 'ff-tour-hint' }, step.hint) : null,
      h('div', { className: 'ff-tour-dots' },
        steps.map((item, position) => h('button', {
          key: item.id,
          type: 'button',
          className: `ff-tour-dot${position === index ? ' is-active' : ''}${position < index ? ' is-done' : ''}`,
          title: item.title,
          'aria-label': item.title,
          onClick: () => go(position),
        }))),
      h('div', { className: 'ff-tour-actions' },
        needsSwitch ? h(Button, { variant: 'soft', size: 'sm', icon: 'chevronRight', onClick: () => onGo(step.tab) }, step.actionLabel) : null,
        h('span', { className: 'ff-spacer' }),
        h(Button, { variant: 'ghost', size: 'sm', disabled: index === 0, onClick: () => go(index - 1) }, t('tutorial.prev')),
        isLast
          ? h(Button, { variant: 'primary', size: 'sm', icon: 'check', onClick: onClose }, t('tutorial.done'))
          : h(Button, { variant: 'primary', size: 'sm', onClick: () => go(index + 1) }, t('tutorial.next'))))

      return h('div', {
        className: `ff-tour is-${layout.mode}`,
        ref: panel,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('tutorial.title'),
      },
      layout.mode === 'floating' && rect !== null
        ? h('div', {
          className: 'ff-tour-dim',
          style: {
            left: rect.left - 6,
            top: rect.top - 6,
            width: rect.width + 12,
            height: rect.height + 12,
          },
        })
        : h('div', { className: 'ff-tour-dim is-solid' }),
        callout)
    }

    /**
     * Where the tour card goes, decided from measurements only.
     *
     * Modes, in order of preference:
     *   floating — beside the spotlight, below or above it, when it fits;
     *   docked   — pinned to the bottom edge when neither side has room, so the
     *              buttons stay on screen while the panel is short;
     *   centred  — nothing to point at, so the card sits in the middle;
     *   sheet    — the panel is too small to point at anything, so the card fills
     *              it and scrolls internally.
     * The floating box always lies inside [margin, panel - margin]; the other
     * modes are anchored to the panel edges by CSS. That is what stops a short
     * window trapping the user mid-tour.
     */
    function tourLayout({ rect, cardHeight, panelWidth, panelHeight }) {
      const margin = 10
      const gap = 14
      const safeHeight = panelHeight > 0 ? panelHeight : 600
      const safeWidth = panelWidth > 0 ? panelWidth : 800
      const height = Math.min(cardHeight > 0 ? cardHeight : 320, Math.max(120, safeHeight - margin * 2))
      const width = Math.min(340, Math.max(200, safeWidth - margin * 2))

      // Too small to cut a hole in: use the whole panel.
      if (safeWidth < 360 || safeHeight < 320) return { mode: 'sheet', style: null, width: safeWidth, height: safeHeight }
      if (rect === null) return { mode: 'centred', style: null, width, height }

      const targetOnScreen = rect.top >= 0 && rect.top + rect.height <= safeHeight
      const below = rect.top + rect.height + gap
      const above = rect.top - height - gap
      const fitsBelow = targetOnScreen && below + height <= safeHeight - margin
      const fitsAbove = targetOnScreen && above >= margin
      if (fitsBelow || fitsAbove) {
        const left = Math.max(margin, Math.min(safeWidth - width - margin, rect.left + rect.width / 2 - width / 2))
        return {
          mode: 'floating',
          style: { width, left, top: fitsBelow ? below : above },
          width,
          height,
        }
      }
      // Neither side fits: dock it, where the buttons are guaranteed to be visible.
      return { mode: 'docked', style: null, width: safeWidth, height: Math.min(height, safeHeight * 0.62) }
    }

    // -------------------------------------------------------------- profile UI

    function ProfileEditorModal({ profile, onClose, onSaved, t }) {
      const [form, setForm] = useState(() => ({
        name: profile?.name ?? '',
        role: profile?.role ?? '',
        organization: profile?.organization ?? '',
        background: profile?.background ?? '',
        responsibilities: profile?.responsibilities ?? '',
        style: profile?.style ?? '',
        constraints: (profile?.constraints ?? []).join('\n'),
      }))
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')
      const update = (key) => (event) => setForm(previous => ({ ...previous, [key]: event.target.value }))
      const submit = async () => {
        if (form.name.trim() === '') { setError(t('profiles.nameRequired')); return }
        setSaving(true)
        setError('')
        try {
          const payload = {
            name: form.name,
            role: form.role,
            organization: form.organization,
            background: form.background,
            responsibilities: form.responsibilities,
            style: form.style,
            constraints: form.constraints.split(/\n+/).map(line => line.trim()).filter(Boolean),
          }
          const result = profile === null || profile === undefined
            ? await callAction('profile.create', payload)
            : await callAction('profile.update', { profileId: profile.id, ...payload })
          onSaved?.(result, profile === null || profile === undefined)
          onClose()
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setSaving(false)
        }
      }
      return h(Modal, {
        title: profile === null || profile === undefined ? t('profiles.editorTitle') : t('profiles.editorEditTitle'),
        subtitle: t('create.profileHint'),
        onClose,
        size: 'wide',
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, { key: 'save', variant: 'primary', disabled: saving, onClick: submit }, saving ? h(Spinner) : null, t('profiles.save')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      h(Field, { label: t('profiles.name'), required: true }, h('input', { className: 'ff-input', value: form.name, onChange: update('name'), placeholder: t('profiles.namePlaceholder') })),
      h('div', { className: 'ff-grid ff-grid-2' },
        h(Field, { label: t('profiles.role') }, h('input', { className: 'ff-input', value: form.role, onChange: update('role'), placeholder: t('profiles.rolePlaceholder') })),
        h(Field, { label: t('profiles.organization') }, h('input', { className: 'ff-input', value: form.organization, onChange: update('organization') }))),
      h(Field, { label: t('profiles.background') }, h('textarea', { className: 'ff-textarea', value: form.background, onChange: update('background'), placeholder: t('profiles.backgroundPlaceholder') })),
      h('div', { className: 'ff-grid ff-grid-2' },
        h(Field, { label: t('profiles.responsibilities') }, h('textarea', { className: 'ff-textarea', value: form.responsibilities, onChange: update('responsibilities') })),
        h(Field, { label: t('profiles.style') }, h('textarea', { className: 'ff-textarea', value: form.style, onChange: update('style'), placeholder: t('profiles.stylePlaceholder') }))),
      h(Field, { label: t('profiles.constraints'), hint: t('detail.intentPlaceholder') }, h('textarea', { className: 'ff-textarea', value: form.constraints, onChange: update('constraints') })))
    }

    // --------------------------------------------------------------- app shell

    function App({ t, uiWorkspace }) {
      const [state, setState] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [tab, setTab] = useState('tasks')
      const [showTutorial, setShowTutorial] = useState(false)
      const [selectedTaskId, setSelectedTaskId] = useState(null)
      const [toast, setToast] = useState(null)
      const [profileEditor, setProfileEditor] = useState(null)
      const [liveJob, setLiveJob] = useState(null)
      const [taskSeed, setTaskSeed] = useState(null)
      const [showPrivacy, setShowPrivacy] = useState(false)
      const [paneRatio, setPaneRatio] = useState(42)
      const [recognitionId, setRecognitionId] = useState(null)
      const [recognition, setRecognition] = useState(null)
      const [liveRecJob, setLiveRecJob] = useState(null)
      const [selectedMarkId, setSelectedMarkId] = useState(null)
      const selectedRef = useRef(null)
      const toastTimer = useRef(null)
      const splitRef = useRef(null)

      const notify = useCallback((message, tone = 'info') => {
        setToast({ message: String(message ?? ''), tone })
        if (toastTimer.current !== null) clearTimeout(toastTimer.current)
        toastTimer.current = setTimeout(() => setToast(null), tone === 'error' ? 7000 : 3600)
      }, [])

      useEffect(() => () => { if (toastTimer.current !== null) clearTimeout(toastTimer.current) }, [])

      const openProfileEditor = useCallback((profile) => setProfileEditor({ profile }), [])

      const load = useCallback(async (taskId) => {
        try {
          const data = await fetchState(taskId)
          setState(data)
          setError('')
          if (typeof data?.task?.id === 'string') {
            selectedRef.current = data.task.id
            setSelectedTaskId(data.task.id)
          }
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        }
      }, [])

      useEffect(() => {
        let alive = true
        ;(async () => {
          try {
            const data = await fetchState()
            if (!alive) return
            setState(data)
            const first = data?.tasks?.[0]?.id
            if (typeof first === 'string') {
              selectedRef.current = first
              setSelectedTaskId(first)
              const full = await fetchState(first)
              if (alive) setState(full)
            }
            const firstRecognition = data?.recognitions?.[0]?.id
            if (typeof firstRecognition === 'string') setRecognitionId(firstRecognition)
          } catch (failure) {
            if (alive) setError(String(failure?.message ?? failure))
          } finally {
            if (alive) setLoading(false)
          }
        })()
        return () => { alive = false }
      }, [])

      const reload = useCallback(() => load(selectedRef.current), [load])

      const selectTask = useCallback(async (taskId) => {
        selectedRef.current = taskId
        setSelectedTaskId(taskId)
        setLiveJob(null)
        setSelectedMarkId(null)
        await load(taskId)
      }, [load])

      const loadRecognition = useCallback(async (id) => {
        if (typeof id !== 'string' || id === '') { setRecognition(null); return }
        try {
          const detail = await callAction('recognition.get', { recognitionId: id })
          setRecognition(detail)
        } catch (failure) {
          setRecognition(null)
          notify(String(failure?.message ?? failure), 'error')
        }
      }, [notify])

      useEffect(() => {
        if (tab !== 'recognize') return
        if (recognitionId === null) { setRecognition(null); return }
        loadRecognition(recognitionId)
      }, [tab, recognitionId, loadRecognition])

      // Recognition jobs report their own progress.
      const runningRecognition = (recognition?.job ?? []).find(job => job.status === 'running')
      const recJobId = runningRecognition?.id
      useEffect(() => {
        if (typeof recJobId !== 'string') return undefined
        let alive = true
        const tick = async () => {
          try {
            const response = await callAction('job.get', { jobId: recJobId })
            if (!alive) return
            setLiveRecJob(response.job)
            if (response.job.status !== 'running') {
              alive = false
              if (response.job.status === 'done') notify(t('recognize.done'))
              else if (response.job.status === 'error') notify(`${t('recognize.failed')}：${response.job.error ?? ''}`, 'error')
              setLiveRecJob(null)
              await loadRecognition(recognitionId)
              await reload()
            }
          } catch (failure) {
            if (alive) notify(String(failure?.message ?? failure), 'error')
          }
        }
        tick()
        const timer = setInterval(tick, 1500)
        return () => { alive = false; clearInterval(timer) }
      }, [recJobId, recognitionId, loadRecognition, reload, notify, t])

      const runningJob = state?.task?.jobs?.find(job => job.status === 'running')
      const runningId = runningJob?.id
      useEffect(() => {
        if (typeof runningId !== 'string') return undefined
        let alive = true
        const tick = async () => {
          try {
            const response = await callAction('job.get', { jobId: runningId })
            if (!alive) return
            setLiveJob(response.job)
            if (response.job.status !== 'running') {
              alive = false
              if (response.job.status === 'done') notify(fill(t('gen.done'), { n: response.job.result?.sequence ?? '' }))
              else if (response.job.status === 'cancelled') notify(t('gen.cancelled'))
              else notify(`${t('gen.failed')}：${response.job.error ?? ''}`, 'error')
              setLiveJob(null)
              await reload()
            }
          } catch (failure) {
            if (alive) notify(String(failure?.message ?? failure), 'error')
          }
        }
        tick()
        const timer = setInterval(tick, 1500)
        return () => { alive = false; clearInterval(timer) }
      }, [runningId, reload, notify, t])

      // Splitter: the render pane keeps a share of the width the user chose.
      const startDrag = (event) => {
        event.preventDefault()
        const container = splitRef.current
        if (container === null) return
        const rect = container.getBoundingClientRect()
        const move = (moveEvent) => {
          const ratio = ((rect.right - moveEvent.clientX) / rect.width) * 100
          setPaneRatio(Math.max(24, Math.min(66, ratio)))
        }
        const up = () => {
          window.removeEventListener('mousemove', move)
          window.removeEventListener('mouseup', up)
          document.body.style.cursor = ''
        }
        document.body.style.cursor = 'col-resize'
        window.addEventListener('mousemove', move)
        window.addEventListener('mouseup', up)
      }

      const checkout = useCallback(async (nodeId) => {
        const taskId = selectedRef.current
        if (typeof taskId !== 'string') return
        try {
          await callAction('node.checkout', { taskId, nodeId })
          await load(taskId)
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }, [load, notify])

      const switchBranch = useCallback(async (forkId, childId) => {
        const taskId = selectedRef.current
        if (typeof taskId !== 'string') return
        try {
          await callAction('node.branch', { taskId, forkId, childId })
          await load(taskId)
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }, [load, notify])

      const addMark = useCallback(async (payload) => {
        const taskId = selectedRef.current
        if (typeof taskId !== 'string') return { ok: false, error: t('tasks.noneSelected') }
        try {
          await callAction('review.mark.add', { taskId, ...payload })
          notify(t('review.markAdded'))
          await load(taskId)
          return { ok: true }
        } catch (failure) {
          const message = String(failure?.message ?? failure)
          notify(message, 'error')
          return { ok: false, error: message }
        }
      }, [load, notify, t])

      const retryConvert = useCallback(async (nodeId) => {
        const taskId = selectedRef.current
        if (typeof taskId !== 'string') return
        try {
          const result = await callAction('task.convert', { taskId, nodeId })
          if (Array.isArray(result.warnings) && result.warnings.length > 0) notify(result.warnings.join('；'), 'error')
          else notify(t('gen.retried'))
          await load(taskId)
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }, [load, notify, t])

      const selectRecognition = useCallback(async (id) => {
        setRecognitionId(id)
        setLiveRecJob(null)
        if (id === null) setRecognition(null)
        else await loadRecognition(id)
      }, [loadRecognition])

      const selectAttempt = useCallback(async (attemptId) => {
        if (recognitionId === null) return
        try {
          await callAction('recognition.select', { recognitionId, attemptId })
          await loadRecognition(recognitionId)
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }, [recognitionId, loadRecognition, notify])

      if (loading) {
        return h('div', { className: 'ff-root' },
          h('style', null, CSS),
          h('div', { className: 'ff-header' },
            h('div', { className: 'ff-headrow' },
              h('div', { className: 'ff-logo' }, h(Icon, { name: 'logo', size: 20 })),
              h('div', { className: 'ff-headtext' },
                h('h1', { className: 'ff-title' }, t('app.title')),
                h('div', { className: 'ff-sub' }, t('app.subtitle'))))),
          h('div', { className: 'ff-content' },
            h('div', { className: 'ff-content-inner' },
              h(EmptyState, { title: t('app.loading'), icon: 'logo' }))))
      }

      if (error !== '' || state === null) {
        return h('div', { className: 'ff-root' },
          h('style', null, CSS),
          h('div', { className: 'ff-header' },
            h('div', { className: 'ff-headrow' },
              h('div', { className: 'ff-logo' }, h(Icon, { name: 'logo', size: 20 })),
              h('div', { className: 'ff-headtext' }, h('h1', { className: 'ff-title' }, t('app.title')))),
          ),
          h('div', { className: 'ff-content' },
            h('div', { className: 'ff-content-inner' },
              h(EmptyState, {
                title: t('app.loadError'),
                body: `${t('app.loadErrorBody')}${error ? `\n${error}` : ''}`,
                action: h(Button, { variant: 'primary', onClick: () => window.location.reload() }, t('app.retry')),
              }))))
      }

      const tasks = state.tasks ?? []
      const tabs = [
        { id: 'tasks', label: t('tab.tasks'), count: tasks.length },
        { id: 'recognize', label: t('tab.recognize'), count: (state.recognitions ?? []).length },
        { id: 'manager', label: t('tab.manager'), count: tasks.length },
        { id: 'profiles', label: t('tab.profiles'), count: (state.profiles ?? []).length },
        { id: 'skills', label: t('tab.skills'), count: (state.skills ?? []).length },
        { id: 'settings', label: t('tab.settings'), count: null },
      ]

      return h('div', { className: 'ff-root' },
        h('style', null, CSS),
        h('div', { className: 'ff-header' },
          h('div', { className: 'ff-headrow' },
            h('div', { className: 'ff-logo' }, h(Icon, { name: 'logo', size: 20 })),
            h('div', { className: 'ff-headtext' },
              h('h1', { className: 'ff-title' }, t('app.title')),
              h('div', { className: 'ff-sub' }, t('app.subtitle'))),
            h('div', { className: 'ff-headactions' },
              h('div', { className: 'ff-badges' },
                h(Badge, { tone: 'brand' }, h(Icon, { name: 'folder', size: 11 }), t('app.localStore')),
                h(Badge, {
                  tone: 'warn',
                  title: t('app.modelNoticeHint'),
                  onClick: () => setShowPrivacy(true),
                }, h(Icon, { name: 'warning', size: 11 }), t('app.modelNotice'))),
              h(Button, { variant: 'soft', size: 'sm', icon: 'book', onClick: () => setShowTutorial(true), title: t('tutorial.openHint') }, t('tutorial.open')),
              h(Button, { variant: 'ghost', size: 'sm', icon: 'refresh', onClick: reload, title: t('app.refresh') }, t('app.refresh')))),
          h('div', { className: 'ff-tabs', role: 'tablist' },
            tabs.map(item => h('button', {
              key: item.id,
              type: 'button',
              role: 'tab',
              className: `ff-tab${tab === item.id ? ' is-active' : ''}`,
              'aria-selected': tab === item.id,
              'data-tour': `tab-${item.id}`,
              onClick: () => setTab(item.id),
            }, item.label, item.count !== null ? h('span', { className: 'ff-tab-count' }, item.count) : null)))),
        h('div', { className: 'ff-split', ref: splitRef },
          h('div', { className: 'ff-split-main' },
            h('div', { className: 'ff-content' },
              h('div', { className: 'ff-content-inner' },
                tab === 'tasks' ? h(TasksTab, {
                  state,
                  t,
                  selectedTaskId,
                  onSelectTask: selectTask,
                  reload,
                  notify,
                  openProfileEditor,
                  goProfiles: () => setTab('profiles'),
                  uiWorkspace,
                  liveJob,
                  taskSeed,
                  onClearTaskSeed: () => setTaskSeed(null),
                  onSelectMark: setSelectedMarkId,
                  selectedMarkId,
                }) : null,
                tab === 'manager' ? h(TaskManager, {
                  state,
                  t,
                  selectedTaskId,
                  onSelectTask: selectTask,
                  reload,
                  notify,
                }) : null,
                tab === 'recognize' ? h(RecognizeTab, {
                  state,
                  t,
                  selectedId: recognitionId,
                  onSelect: selectRecognition,
                  detail: recognition,
                  liveJob: liveRecJob,
                  reload: async () => { await reload(); if (recognitionId !== null) await loadRecognition(recognitionId) },
                  notify,
                  uiWorkspace,
                  onSelectAttempt: selectAttempt,
                }) : null,
                tab === 'profiles' ? h(ProfilesTab, {
                  state,
                  t,
                  reload,
                  notify,
                  uiWorkspace,
                  openProfileEditor,
                  onCreateTask: (profileId) => {
                    setTab('tasks')
                    setTaskSeed({ profileId, nonce: Date.now() })
                  },
                }) : null,
                tab === 'skills' ? h(SkillsTab, { state, t, reload, notify }) : null,
                tab === 'settings' ? h(SettingsTab, { state, t, reload, notify }) : null,))),
          h('div', {
            className: 'ff-splitter',
            role: 'separator',
            'aria-orientation': 'vertical',
            title: t('pane.resize'),
            onMouseDown: startDrag,
          }),
          h('div', { className: 'ff-split-pane', style: { width: `${paneRatio}%` } },
            h(RenderPane, {
              t,
              tab,
              task: state.task,
              recognition,
              recognitionId,
              selectedMarkId,
              onSelectMark: setSelectedMarkId,
              onAddMark: addMark,
              onCheckout: checkout,
              onSwitchBranch: switchBranch,
              onRetryConvert: retryConvert,
              onSelectAttempt: selectAttempt,
              notify,
            }))),
        showTutorial ? h(TutorialModal, {
          t,
          activeTab: tab,
          onClose: () => setShowTutorial(false),
          onGo: (next) => setTab(next),
        }) : null,
        showPrivacy ? h(DataFlowModal, {
          t,
          onClose: () => setShowPrivacy(false),
          onOpenSettings: () => { setShowPrivacy(false); setTab('settings') },
        }) : null,
        profileEditor !== null ? h(ProfileEditorModal, {
          profile: profileEditor.profile,
          t,
          onClose: () => setProfileEditor(null),
          onSaved: (_result, created) => {
            notify(created ? t('profiles.created') : t('profiles.saved'))
            reload()
          },
        }) : null,
        h(Toast, { toast }))
    }

    // ------------------------------------------------------------------ tasks

    /**
     * Task management: browse every task, open one to continue it, or delete it.
     * Sits under the filling page so a long task detail never hides the list.
     */
        /**
     * Task management: browse every task, open one to continue it, archive a
     * batch, or delete a batch. Sits under the filling page so a long task
     * detail never hides the list.
     */
    function TaskManager({ state, t, selectedTaskId, onSelectTask, reload, notify }) {
      const [query, setQuery] = useState('')
      const [categoryId, setCategoryId] = useState('')
      const [sort, setSort] = useState('updated')
      const [showArchived, setShowArchived] = useState(false)
      const [selected, setSelected] = useState(() => new Set())
      const [confirm, setConfirm] = useState(null)
      const [busy, setBusy] = useState('')

      const tasks = state.tasks ?? []
      const categories = (state.categories ?? []).filter(category => tasks.some(task => task.categoryId === category.id))
      const archivedCount = tasks.filter(task => task.archived === true).length

      const filtered = useMemo(() => {
        const needle = query.trim().toLowerCase()
        const rows = tasks.filter(task => {
          if (showArchived === false && task.archived === true) return false
          if (categoryId !== '' && task.categoryId !== categoryId) return false
          if (needle === '') return true
          return [task.name, task.categoryName, task.profileName, task.summary]
            .some(value => String(value ?? '').toLowerCase().includes(needle))
        })
        const sorted = [...rows]
        if (sort === 'name') sorted.sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-CN'))
        else if (sort === 'versions') sorted.sort((a, b) => (b.nodeCount ?? 0) - (a.nodeCount ?? 0))
        else if (sort === 'marks') sorted.sort((a, b) => (b.openMarks ?? 0) - (a.openMarks ?? 0))
        else sorted.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
        return sorted
      }, [tasks, query, categoryId, sort, showArchived])

      // A selection must never outlive the rows it pointed at.
      useEffect(() => {
        const visible = new Set(filtered.map(task => task.id))
        setSelected(previous => {
          const next = new Set([...previous].filter(id => visible.has(id)))
          if (next.size === previous.size) return previous
          return next
        })
      }, [filtered])

      const selectedIds = [...selected]
      const allVisibleSelected = filtered.length > 0 && filtered.every(task => selected.has(task.id))
      const toggleOne = (taskId) => {
        setSelected(previous => {
          const next = new Set(previous)
          if (next.has(taskId)) next.delete(taskId)
          else next.add(taskId)
          return next
        })
      }
      const toggleAll = () => {
        setSelected(allVisibleSelected ? new Set() : new Set(filtered.map(task => task.id)))
      }

      const open = (taskId) => {
        onSelectTask(taskId)
        // The filling page sits above the manager, so bring it back into view.
        const scroller = document.querySelector('.ff-content')
        if (scroller !== null && typeof scroller.scrollTo === 'function') {
          scroller.scrollTo({ top: 0, behavior: 'smooth' })
        } else if (typeof window.scrollTo === 'function') {
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }
      }

      const afterRemoval = async (removedIds) => {
        setSelected(new Set())
        if (removedIds.includes(selectedTaskId)) {
          const remaining = tasks.filter(task => !removedIds.includes(task.id) && task.archived !== true)
          await onSelectTask(remaining[0]?.id ?? null)
        } else {
          await reload()
        }
      }

      const setArchived = async (ids, archived) => {
        setBusy(archived ? 'archive' : 'unarchive')
        try {
          const result = await callAction(archived ? 'task.archive' : 'task.unarchive', { taskIds: ids })
          const done = (result.updated ?? []).length
          const failed = result.failed ?? []
          if (failed.length === 0) notify(fill(archived ? t('manager.archivedN') : t('manager.unarchivedN'), { n: done }))
          else notify(fill(t('manager.partial'), { n: done, failed: failed.length }) + `：${failed.map(item => item.error).join('；')}`, 'error')
          await afterRemoval(archived ? ids : [])
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setBusy('')
        }
      }

      const removeMany = (ids) => {
        const names = tasks.filter(task => ids.includes(task.id)).map(task => task.name)
        setConfirm({
          title: fill(t('manager.deleteNTitle'), { n: ids.length }),
          body: `${fill(t('manager.deleteBody'), { name: names.slice(0, 3).join('、') + (names.length > 3 ? ' 等' : '') })}\n\n${t('manager.deleteBatchHint')}`,
          danger: true,
          onConfirm: async () => {
            setBusy('delete')
            try {
              const result = await callAction('task.deleteMany', { taskIds: ids })
              const done = (result.deleted ?? []).map(item => item.id)
              const failed = result.failed ?? []
              setConfirm(null)
              if (failed.length === 0) notify(fill(t('manager.deletedN'), { n: done.length }))
              else notify(fill(t('manager.partial'), { n: done.length, failed: failed.length }) + `：${failed.map(item => item.error).join('；')}`, 'error')
              await afterRemoval(done)
            } catch (failure) {
              notify(String(failure?.message ?? failure), 'error')
            } finally {
              setBusy('')
            }
          },
        })
      }

      const statusBadge = (task) => {
        if (task.lastJob?.status === 'running') return h(Badge, { tone: 'warn' }, t('manager.running'))
        if (task.lastJob?.status === 'error') return h(Badge, { tone: 'error' }, t('tasks.lastFailed'))
        if ((task.nodeCount ?? 0) > 0) return h(Badge, { tone: 'success' }, t('manager.generated'))
        return h(Badge, { tone: 'idle' }, t('manager.draft'))
      }

      return h('section', { className: 'ff-manager' },
        h('div', { className: 'ff-section-head' },
          h('h2', null, t('manager.title'), h('span', { className: 'ff-badge ff-badge-idle', style: { marginLeft: 8 } }, tasks.length)),
          h('div', { className: 'ff-row' },
            h('div', { style: { position: 'relative' } },
              h('input', {
                className: 'ff-input',
                value: query,
                onChange: event => setQuery(event.target.value),
                placeholder: t('manager.search'),
                style: { paddingLeft: 30, width: 210 },
              }),
              h('span', { style: { position: 'absolute', left: 9, top: 9, color: 'var(--dsw-alias-label-secondary)' } }, h(Icon, { name: 'search', size: 14 }))),
            h('select', { className: 'ff-select', style: { width: 150 }, value: categoryId, onChange: event => setCategoryId(event.target.value) },
              h('option', { value: '' }, t('manager.allCategories')),
              categories.map(category => h('option', { key: category.id, value: category.id }, category.name))),
            h('select', { className: 'ff-select', style: { width: 145 }, value: sort, onChange: event => setSort(event.target.value) },
              h('option', { value: 'updated' }, t('manager.sortUpdated')),
              h('option', { value: 'versions' }, t('manager.sortVersions')),
              h('option', { value: 'marks' }, t('manager.sortMarks')),
              h('option', { value: 'name' }, t('manager.sortName'))))),
        h('div', { className: 'ff-hint', style: { marginBottom: 8 } }, t('manager.hint')),
        h('div', { className: 'ff-manager-bar' },
          h('label', { className: 'ff-check' },
            h('input', {
              type: 'checkbox',
              checked: allVisibleSelected,
              disabled: filtered.length === 0,
              onChange: toggleAll,
              'aria-label': t('manager.selectAll'),
            }),
            t('manager.selectAll')),
          archivedCount > 0
            ? h('label', { className: 'ff-check' },
              h('input', { type: 'checkbox', checked: showArchived, onChange: () => setShowArchived(value => !value) }),
              fill(t('manager.showArchived'), { n: archivedCount }))
            : null,
          h('span', { className: 'ff-spacer' }),
          selectedIds.length > 0
            ? h('span', { className: 'ff-badge ff-badge-brand' }, fill(t('manager.selectedN'), { n: selectedIds.length }))
            : h('span', { className: 'ff-small ff-muted' }, t('manager.selectHint')),
          h(Button, {
            variant: 'soft',
            size: 'sm',
            icon: 'folder',
            disabled: selectedIds.length === 0 || busy !== '',
            onClick: () => setArchived(selectedIds, true),
          }, busy === 'archive' ? h(Spinner) : null, t('manager.archive')),
          showArchived
            ? h(Button, {
              variant: 'ghost',
              size: 'sm',
              icon: 'refresh',
              disabled: selectedIds.length === 0 || busy !== '',
              onClick: () => setArchived(selectedIds, false),
            }, busy === 'unarchive' ? h(Spinner) : null, t('manager.unarchive'))
            : null,
          h(Button, {
            variant: 'danger',
            size: 'sm',
            icon: 'trash',
            disabled: selectedIds.length === 0 || busy !== '',
            onClick: () => removeMany(selectedIds),
          }, busy === 'delete' ? h(Spinner) : null, t('manager.deleteSelected'))),
        tasks.length === 0
          ? h('div', { className: 'ff-empty', style: { padding: '20px 16px' } },
            h('strong', null, t('tasks.emptyTitle')),
            h('div', { className: 'ff-hint' }, t('manager.emptyBody')))
          : h('div', { className: 'ff-card', style: { padding: 0, overflow: 'hidden' } },
            h('table', { className: 'ff-table' },
              h('thead', null,
                h('tr', null,
                  h('th', { style: { width: 34 } }),
                  h('th', null, t('manager.colName')),
                  h('th', null, t('manager.colCategory')),
                  h('th', null, t('manager.colProfile')),
                  h('th', null, t('manager.colVersions')),
                  h('th', null, t('manager.colMarks')),
                  h('th', null, t('manager.colStatus')),
                  h('th', null, t('manager.colUpdated')),
                  h('th', null, ''))),
              h('tbody', null,
                filtered.map(task => h('tr', {
                  key: task.id,
                  className: `ff-manager-row${task.id === selectedTaskId ? ' is-selected' : ''}${task.archived === true ? ' is-archived' : ''}${selected.has(task.id) ? ' is-checked' : ''}`,
                  onClick: () => open(task.id),
                },
                h('td', { onClick: (event) => event.stopPropagation() },
                  h('input', {
                    type: 'checkbox',
                    checked: selected.has(task.id),
                    onChange: () => toggleOne(task.id),
                    'aria-label': fill(t('manager.selectOne'), { name: task.name }),
                  })),
                h('td', null,
                  h('div', { style: { fontWeight: 600 } },
                    task.name,
                    task.archived === true ? h('span', { className: 'ff-badge ff-badge-idle', style: { marginLeft: 6 } }, t('manager.archivedTag')) : null),
                  task.summary ? h('div', { className: 'ff-small ff-muted' }, clampSummary(task.summary)) : null),
                h('td', null, h('span', { className: 'ff-badge ff-badge-idle' }, task.categoryName)),
                h('td', null, task.profileName || t('app.none')),
                h('td', null, (task.nodeCount ?? 0) === 0
                  ? t('manager.noVersion')
                  : `v${task.sequence ?? task.nodeCount} · ${fill(t('pane.nodes'), { n: task.nodeCount })}`),
                h('td', null, (task.openMarks ?? 0) > 0
                  ? h(Badge, { tone: 'warn' }, String(task.openMarks))
                  : h('span', { className: 'ff-small ff-muted' }, '—')),
                h('td', null, statusBadge(task)),
                h('td', { className: 'ff-small ff-muted' }, formatTime(task.updatedAt)),
                h('td', { style: { textAlign: 'right', whiteSpace: 'nowrap' }, onClick: (event) => event.stopPropagation() },
                  h(Button, {
                    variant: task.id === selectedTaskId ? 'soft' : 'ghost',
                    size: 'sm',
                    icon: 'arrowRight',
                    onClick: () => open(task.id),
                  }, task.id === selectedTaskId ? t('manager.continue') : t('manager.open')),
                  task.archived === true
                    ? h(Button, {
                      variant: 'ghost',
                      size: 'sm',
                      icon: 'refresh',
                      disabled: busy !== '',
                      onClick: () => setArchived([task.id], false),
                    }, t('manager.unarchive'))
                    : h(Button, {
                      variant: 'ghost',
                      size: 'sm',
                      icon: 'folder',
                      disabled: busy !== '',
                      'aria-label': t('manager.archive'),
                      title: t('manager.archive'),
                      onClick: () => setArchived([task.id], true),
                    }),
                  h(Button, {
                    variant: 'ghost',
                    size: 'sm',
                    icon: 'trash',
                    title: t('manager.deleteTitle'),
                    'aria-label': t('manager.deleteTitle'),
                    onClick: () => removeMany([task.id]),
                  }))))))),
        filtered.length === 0 && tasks.length > 0
          ? h('div', { className: 'ff-hint', style: { padding: '10px 2px' } },
            t('manager.noMatch'),
            archivedCount > 0 && showArchived === false
              ? h('div', { style: { marginTop: 4 } }, fill(t('manager.archivedHidden'), { n: archivedCount }))
              : null)
          : null,
        confirm !== null ? h(ConfirmModal, { ...confirm, t, busy: busy === 'delete', onClose: () => setConfirm(null) }) : null)
    }

    /** One-line version summary for the manager table. */
    function clampSummary(summary) {
      const text = String(summary ?? '').replace(/\s+/g, ' ').trim()
      return text.length > 60 ? `${text.slice(0, 60)}…` : text
    }

    function TasksTab({ state, t, selectedTaskId, onSelectTask, reload, notify, openProfileEditor, goProfiles, uiWorkspace, liveJob, taskSeed, onClearTaskSeed, onSelectMark, selectedMarkId }) {
      const [creating, setCreating] = useState(false)
      const [query, setQuery] = useState('')
      useEffect(() => {
        if (taskSeed !== null && taskSeed !== undefined) setCreating(true)
      }, [taskSeed?.nonce])
      const tasks = state.tasks ?? []
      // Archived tasks leave the rail; the one being worked on stays visible.
      const visibleTasks = useMemo(
        () => tasks.filter(task => task.archived !== true || task.id === selectedTaskId),
        [tasks, selectedTaskId],
      )
      const filtered = useMemo(() => {
        const needle = query.trim().toLowerCase()
        if (needle === '') return visibleTasks
        return visibleTasks.filter(task => [task.name, task.categoryName, task.profileName].some(value => String(value ?? '').toLowerCase().includes(needle)))
      }, [visibleTasks, query])
      const selected = state.task?.id === selectedTaskId ? state.task : null

      return h('div', { className: 'ff-task-layout' },
        h('div', { className: 'ff-task-list' },
          h('div', { className: 'ff-row', style: { gap: 6 } },
            h('div', { style: { position: 'relative', flex: 1 } },
              h('input', {
                className: 'ff-input',
                value: query,
                onChange: event => setQuery(event.target.value),
                placeholder: t('tasks.searchPlaceholder'),
                style: { paddingLeft: 30 },
              }),
              h('span', { style: { position: 'absolute', left: 9, top: 9, color: 'var(--dsw-alias-label-secondary)' } }, h(Icon, { name: 'search', size: 14 }))),
            h(Button, { 'data-tour': 'new-task', variant: 'primary', size: 'sm', icon: 'plus', onClick: () => setCreating(true) }, t('tasks.create'))),
          filtered.length === 0 ? h('div', { className: 'ff-empty', style: { padding: '18px 12px' } },
            h('strong', null, visibleTasks.length === 0 ? t('tasks.emptyTitle') : t('tasks.noMatch')),
            visibleTasks.length === 0 ? h('div', { className: 'ff-hint' }, t('tasks.emptyBody')) : null) : null,
          filtered.map(task => h('button', {
            key: task.id,
            type: 'button',
            className: `ff-task-item${task.id === selectedTaskId ? ' is-active' : ''}`,
            onClick: () => onSelectTask(task.id),
          },
          h('span', { className: 'ff-task-name' }, task.name),
          h('span', { className: 'ff-task-meta' },
            h('span', { className: 'ff-badge ff-badge-idle' }, task.categoryName),
            task.sequence > 0
              ? h('span', null, `v${task.sequence} · ${task.nodeCount} ${t('pane.nodes')}`)
              : h('span', null, t('ver.empty')),
            task.openMarks > 0 ? h('span', { className: 'ff-badge ff-badge-warn' }, fill(t('tasks.marks'), { n: task.openMarks })) : null),
          task.lastJob?.status === 'error' ? h('span', { className: 'ff-badge ff-badge-error' }, t('tasks.lastFailed')) : null))),
        h('div', { className: 'ff-task-detail' },
          selected === null
            ? h(EmptyState, {
              title: tasks.length === 0 ? t('tasks.emptyTitle') : t('tasks.noneSelected'),
              body: tasks.length === 0 ? t('tasks.emptyBody') : null,
              action: h(Button, { variant: 'primary', icon: 'plus', onClick: () => setCreating(true) }, t('tasks.create')),
            })
            : h(TaskDetail, {
              state,
              task: selected,
              t,
              reload,
              notify,
              openProfileEditor,
              goProfiles,
              uiWorkspace,
              liveJob,
              onSelectMark,
              selectedMarkId,
            })),
        creating ? h(TaskCreateModal, {
          state,
          t,
          initialProfileId: taskSeed?.profileId ?? '',
          onClose: () => { setCreating(false); onClearTaskSeed?.() },
          onCreated: async (taskId) => {
            setCreating(false)
            onClearTaskSeed?.()
            await onSelectTask(taskId)
            notify(t('tasks.created'))
          },
          openProfileEditor,
        }) : null)
    }

    function TaskCreateModal({ state, t, onClose, onCreated, openProfileEditor, initialProfileId }) {
      const profiles = state.profiles ?? []
      const categories = state.categories ?? []
      const [name, setName] = useState('')
      const [categoryId, setCategoryId] = useState(categories[0]?.id ?? 'general')
      const [profileId, setProfileId] = useState(initialProfileId || profiles[0]?.id || '')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      // A profile created from inside this dialog arrives through `state`; keep
      // the select on a real option so the field never renders blank.
      useEffect(() => {
        if (profiles.length === 0) return
        if (profileId !== '' && profiles.some(item => item.id === profileId)) return
        const preferred = profiles.find(item => item.id === initialProfileId)
        setProfileId(preferred?.id ?? profiles[0].id)
      }, [profiles.length, initialProfileId])
      const submit = async () => {
        if (name.trim() === '') { setError(t('create.nameRequired')); return }
        if (profileId === '') { setError(t('create.profileRequired')); return }
        setBusy(true)
        setError('')
        try {
          const result = await callAction('task.create', { name, categoryId, profileId })
          await onCreated(result.taskId)
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy(false)
        }
      }
      return h(Modal, {
        title: t('create.title'),
        onClose,
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, { key: 'ok', variant: 'primary', disabled: busy || profiles.length === 0, onClick: submit }, busy ? h(Spinner) : null, t('create.submit')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      profiles.length === 0 ? h('div', { className: 'ff-note' },
        h('strong', null, t('create.noProfile')),
        h('div', { className: 'ff-hint', style: { marginTop: 4 } }, t('create.noProfileBody')),
        h(Button, { variant: 'primary', size: 'sm', icon: 'plus', style: { marginTop: 8 }, onClick: () => openProfileEditor(null) }, t('create.createProfile'))) : null,
      h(Field, { label: t('create.name'), required: true }, h('input', { className: 'ff-input', value: name, onChange: event => setName(event.target.value), placeholder: t('create.namePlaceholder'), autoFocus: true })),
      h('div', { className: 'ff-grid ff-grid-2' },
        h(Field, { label: t('create.category') },
          h('select', { className: 'ff-select', value: categoryId, onChange: event => setCategoryId(event.target.value) },
            categories.map(category => h('option', { key: category.id, value: category.id }, category.name)))),
        h(Field, { label: t('create.profile'), hint: t('create.profileHint') },
          h('select', { className: 'ff-select', value: profileId, onChange: event => setProfileId(event.target.value) },
            profiles.length === 0 ? h('option', { value: '' }, t('app.none')) : null,
            profiles.map(profile => h('option', { key: profile.id, value: profile.id }, profile.name))))))
    }

    // ------------------------------------------------------------ task detail

    function StepCard({ index, title, desc, done, actions, children, t, tour }) {
      return h('section', { className: 'ff-card ff-step', 'data-tour': tour },
        h('div', { className: 'ff-step-head' },
          h('div', { className: `ff-step-index${done ? ' is-done' : ''}` }, done ? h(Icon, { name: 'check', size: 13 }) : index),
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('h3', { className: 'ff-step-title' }, title),
            desc ? h('div', { className: 'ff-step-desc' }, desc) : null),
          actions ? h('div', { className: 'ff-row' }, actions) : null),
        children)
    }

    function statusBadge(parsed, t) {
      if (parsed === null || parsed === undefined) return h(Badge, { tone: 'idle' }, t('detail.raw'))
      if (parsed.status === 'parsed') return h(Badge, { tone: 'success' }, h(Icon, { name: 'sparkles', size: 10 }), t('detail.parsed'))
      if (parsed.status === 'local') return h(Badge, { tone: 'warn' }, t('detail.localParsed'))
      if (parsed.status === 'error') return h(Badge, { tone: 'error' }, t('detail.parseFailed'))
      return h(Badge, { tone: 'idle' }, t('detail.raw'))
    }

    function InputRow({ input, t, busy, onParse, onView, onRemove }) {
      const parsed = input.parsed
      return h('div', { className: 'ff-material' },
        h('div', { className: 'ff-material-head' },
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { className: 'ff-material-name' }, input.name),
            input.manual
              ? null
              : h('div', { className: 'ff-material-meta ff-mono', title: input.path }, input.path || t('detail.noPath')),
            h('div', { className: 'ff-material-meta' },
              statusBadge(parsed, t),
              input.manual ? h('span', { className: 'ff-badge ff-badge-idle' }, t('detail.manual')) : null,
              input.ext ? h('span', null, input.ext.toUpperCase()) : null,
              input.size ? h('span', null, formatBytes(input.size)) : null,
              input.missing ? h('span', { className: 'ff-badge ff-badge-error' }, t('detail.inputMissing')) : null,
              h('span', null, formatTime(input.addedAt)))),
          h('div', { className: 'ff-material-actions' },
            h(Button, { variant: 'ghost', size: 'sm', disabled: busy, onClick: onParse }, busy ? h(Spinner) : h(Icon, { name: 'sparkles', size: 12 }), t('detail.parse')),
            parsed ? h(Button, { variant: 'ghost', size: 'sm', onClick: onView }, t('detail.viewParsed')) : null,
            h(Button, { variant: 'ghost', size: 'sm', onClick: onRemove, title: t('detail.remove') }, h(Icon, { name: 'trash', size: 12 })))),
        parsed?.summary ? h('div', { className: 'ff-material-body' }, parsed.summary) : (input.textPreview ? h('div', { className: 'ff-material-body' }, input.textPreview) : null),
        input.warning ? h('div', { className: 'ff-note ff-note-warn' }, input.warning) : null)
    }

    function TemplateSection({ templates, t, onAdd, onInspect, onPrimary, onRemove }) {
      const list = templates.map(template => h('div', { key: template.id, className: 'ff-material' },
        h('div', { className: 'ff-material-head' },
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { className: 'ff-material-name' },
              template.isPrimary ? h(Icon, { name: 'star', size: 11 }) : null,
              ' ',
              template.name),
            h('div', { className: 'ff-material-meta ff-mono', title: template.path }, template.path),
            h('div', { className: 'ff-material-meta' },
              template.isPrimary ? h(Badge, { tone: 'brand' }, t('detail.primary')) : null,
              h(Badge, { tone: 'idle' }, template.kind === 'xlsx' ? 'XLSX' : 'DOCX'),
              template.exists
                ? h(Badge, { tone: 'success' }, formatBytes(template.size))
                : h(Badge, { tone: 'error' }, t('detail.templateMissing')))),
          h('div', { className: 'ff-material-actions' },
            h(Button, { variant: 'ghost', size: 'sm', icon: 'eye', onClick: () => onInspect(template) }, t('templates.view')),
            template.isPrimary ? null : h(Button, { variant: 'ghost', size: 'sm', icon: 'star', onClick: () => onPrimary(template) }, t('detail.setPrimary')),
            h(Button, { variant: 'ghost', size: 'sm', icon: 'trash', onClick: () => onRemove(template) }, t('detail.removeTemplate'))))))
      return h('div', null,
        h('div', { className: 'ff-note' },
          h('div', { className: 'ff-row' },
            h(Icon, { name: 'folder', size: 13 }),
            h('strong', null, t('detail.templates')),
            h('span', { className: 'ff-spacer' }),
            h(Button, { variant: 'primary', size: 'sm', icon: 'plus', onClick: onAdd }, t('detail.addTemplate'))),
          h('div', { className: 'ff-small ff-muted', style: { marginTop: 4 } }, t('templates.notStored'))),
        templates.length === 0
          ? h('div', { className: 'ff-hint', style: { marginTop: 8 } }, t('detail.noTemplateBody'))
          : h('div', { className: 'ff-list', style: { marginTop: 8 } }, list))
    }

    function InputSection({ title, empty, inputs, t, busy, onAdd, onPaste, onParse, onView, onRemove, tour }) {
      const list = inputs.map(input => h(InputRow, {
        key: input.id,
        input,
        t,
        busy: busy === `parse-${input.id}`,
        onParse: () => onParse(input),
        onView: () => onView(input),
        onRemove: () => onRemove(input),
      }))
      return h('div', { style: { marginTop: 14 }, 'data-tour': tour },
        h('div', { className: 'ff-row', style: { justifyContent: 'space-between' } },
          h('div', { className: 'ff-section-title', style: { marginBottom: 0 } },
            title,
            h('span', { className: 'ff-badge ff-badge-idle' }, inputs.length)),
          h('div', { className: 'ff-row' },
            h(Button, { variant: 'ghost', size: 'sm', icon: 'plus', onClick: onAdd }, t('detail.addFile')),
            h(Button, { variant: 'ghost', size: 'sm', icon: 'edit', onClick: onPaste }, t('detail.pasteContent')))),
        h('div', { className: 'ff-list', style: { marginTop: 8 } },
          inputs.length === 0 ? h('div', { className: 'ff-hint' }, empty) : list))
    }

    function ParseAllRow({ t, busy, onParseAll }) {
      return h('div', { className: 'ff-row', style: { marginTop: 6 } },
        h(Button, { variant: 'soft', size: 'sm', icon: 'sparkles', disabled: busy === 'parse-all', onClick: onParseAll },
          busy === 'parse-all' ? h(Spinner) : null,
          t('detail.parseAll')))
    }

    function PasteInputModal({ kind, taskId, t, onClose, onSaved, notify }) {
      const [name, setName] = useState(kind === 'requirement' ? t('detail.pasteRequirement') : t('detail.pasteReference'))
      const [text, setText] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const submit = async () => {
        if (text.trim() === '') { setError(t('errors.pasteEmpty')); return }
        setBusy(true)
        setError('')
        try {
          await callAction('task.input.addText', { taskId, kind, name, text })
          await onSaved()
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy(false)
        }
      }
      return h(Modal, {
        title: kind === 'requirement' ? t('detail.pasteRequirement') : t('detail.pasteReference'),
        onClose,
        size: 'wide',
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, { key: 'save', variant: 'primary', disabled: busy, onClick: submit }, busy ? h(Spinner) : null, t('app.save')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      h(Field, { label: t('skills.name') }, h('input', { className: 'ff-input', value: name, onChange: event => setName(event.target.value) })),
      h(Field, { label: kind === 'requirement' ? t('detail.requirements') : t('detail.references') }, h('textarea', { className: 'ff-textarea', style: { minHeight: 220 }, value: text, onChange: event => setText(event.target.value), placeholder: t('detail.intentPlaceholder') })))
    }

    function ParsedModal({ input, t, onClose }) {
      const parsed = input.parsed
      if (parsed === null) return null
      const groups = [
        ['requirements', parsed.requirements],
        ['keyPoints', parsed.keyPoints],
        ['dataPoints', parsed.dataPoints],
        ['style', parsed.style],
        ['constraints', parsed.constraints],
        ['risks', parsed.risks],
      ]
      return h(Modal, {
        title: `${t('parsed.title')} · ${input.name}`,
        subtitle: parsed.provider ? `${t('parsed.provider')}：${parsed.provider} / ${parsed.model ?? ''}` : null,
        onClose,
        size: 'wide',
        footer: h(Button, { variant: 'primary', onClick: onClose }, t('app.close')),
      },
      parsed.warning ? h('div', { className: 'ff-note ff-note-warn' }, parsed.warning) : null,
      parsed.status === 'local' ? h('div', { className: 'ff-note' }, t('parsed.localNote')) : null,
      h('div', null,
        h('div', { className: 'ff-section-title' }, t('parsed.summary')),
        h('div', { className: 'ff-hint' }, parsed.summary || t('app.none'))),
      ...groups.map(([key, values]) => (Array.isArray(values) && values.length > 0)
        ? h('div', { key },
          h('div', { className: 'ff-section-title' }, t(`parsed.${key}`)),
          h('ul', { className: 'ff-small', style: { margin: 0, paddingLeft: 18 } }, values.map((value, index) => h('li', { key: index }, value))))
        : null))
    }

    function TaskSettingsModal({ task, state, t, onClose, onSaved, notify }) {
      const [name, setName] = useState(task.name)
      const [categoryId, setCategoryId] = useState(task.categoryId)
      const [profileId, setProfileId] = useState(task.profileId)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const submit = async () => {
        if (name.trim() === '') { setError(t('create.nameRequired')); return }
        setBusy(true)
        setError('')
        try {
          await callAction('task.update', { taskId: task.id, name, categoryId, profileId })
          await onSaved()
          onClose()
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy(false)
        }
      }
      return h(Modal, {
        title: t('app.edit'),
        onClose,
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, { key: 'save', variant: 'primary', disabled: busy, onClick: submit }, busy ? h(Spinner) : null, t('app.save')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      h(Field, { label: t('create.name'), required: true }, h('input', { className: 'ff-input', value: name, onChange: event => setName(event.target.value) })),
      h(Field, { label: t('create.category') },
        h('select', { className: 'ff-select', value: categoryId, onChange: event => setCategoryId(event.target.value) },
          (state.categories ?? []).map(category => h('option', { key: category.id, value: category.id }, category.name)))),
      h(Field, { label: t('create.profile') },
        h('select', { className: 'ff-select', value: profileId, onChange: event => setProfileId(event.target.value) },
          (state.profiles ?? []).map(profile => h('option', { key: profile.id, value: profile.id }, profile.name)))))
    }

    function missingFormatsOf(version) {
      if (version === null || version === undefined) return []
      const have = new Set((version.files ?? []).map(file => file.format))
      const primary = (version.files ?? []).find(file => file.format === 'docx' || file.format === 'xlsx')
      const desired = version.requestedFormats ?? version.formats ?? []
      return desired.filter(format => {
        if (have.has(format)) return false
        if (format === 'pdf') return true
        if (format === 'doc') return primary?.format === 'docx'
        return false
      })
    }

    function TaskDetail({ state, task, t, reload, notify, openProfileEditor, goProfiles, uiWorkspace, liveJob, onSelectMark, selectedMarkId }) {
      const [intent, setIntent] = useState(task.intent ?? { text: '', principles: '', notes: '' })
      const [formats, setFormats] = useState(task.formats ?? [])
      const [busy, setBusy] = useState('')
      const [editing, setEditing] = useState(false)
      const [pasteKind, setPasteKind] = useState(null)
      const [parsedInput, setParsedInput] = useState(null)
      const [confirm, setConfirm] = useState(null)
      const [picker, setPicker] = useState(null)
      const [addBusy, setAddBusy] = useState(false)


      const [inspectingTemplate, setInspectingTemplate] = useState(null)
      const [proposal, setProposal] = useState(null)
      const [proposing, setProposing] = useState(false)
      const [view, setView] = useState(task.node === null ? 'prepare' : 'review')
      const prepareAnchor = useRef(null)
      const reviewAnchor = useRef(null)

      useEffect(() => {
        setIntent(task.intent ?? { text: '', principles: '', notes: '' })
        setFormats(task.formats ?? [])
        setBusy('')
        setView(task.node === null ? 'prepare' : 'review')
      }, [task.id])

      const profiles = state.profiles ?? []
      const profile = profiles.find(item => item.id === task.profileId) ?? task.profile ?? null
      const templates = task.templates ?? []
      const primaryTemplate = templates.find(item => item.isPrimary) ?? templates[0] ?? null
      const isXlsx = primaryTemplate?.kind === 'xlsx'
      const availableFormats = isXlsx ? ['xlsx', 'pdf'] : ['docx', 'doc', 'pdf']
      const node = task.node
      const requirements = (task.inputs ?? []).filter(input => input.kind === 'requirement')
      const references = (task.inputs ?? []).filter(input => input.kind === 'reference')
      const openMarks = (task.marks ?? []).filter(mark => mark.status !== 'absorbed').length
      const intentDirty = JSON.stringify(intent) !== JSON.stringify(task.intent ?? { text: '', principles: '', notes: '' })
      const running = liveJob?.status === 'running' || (task.jobs ?? []).some(job => job.status === 'running')
      const shownJob = liveJob?.status === 'running' ? liveJob : (task.lastJob ?? null)
      const jobProgress = Math.max(3, Math.min(100, Number(shownJob?.progress) || 0))

      const jumpTo = (target) => {
        setView(target)
        const anchor = target === 'review' ? reviewAnchor.current : prepareAnchor.current
        if (anchor !== null) anchor.scrollIntoView({ block: 'start', behavior: 'smooth' })
      }

      const addTemplateByPath = async (path) => {
        await callAction('task.template.add', { taskId: task.id, path })
        setPicker(null)
        notify(t('app.saved'))
        await reload()
      }

      const addInputByPath = async (path, kindArg) => {
        const kind = kindArg ?? picker?.kind ?? 'reference'
        const added = await callAction('task.input.add', { taskId: task.id, kind, path })
        setPicker(null)
        notify(t('app.saved'))
        if (state.settings?.autoParse === true && added.inputId) {
          setBusy(`parse-${added.inputId}`)
          try {
            await callAction('task.input.parse', { taskId: task.id, inputId: added.inputId })
          } catch (failure) {
            notify(String(failure?.message ?? failure), 'error')
          } finally {
            setBusy('')
          }
        }
        await reload()
      }

      const makePrimary = async (template) => {
        try {
          await callAction('task.template.primary', { taskId: task.id, templateRefId: template.id })
          await reload()
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }

      const removeTemplate = (template) => {
        setConfirm({
          title: t('detail.removeTemplate'),
          body: fill(t('templates.removeFromTask'), { name: template.name }),
          danger: true,
          onConfirm: async () => {
            try {
              await callAction('task.template.remove', { taskId: task.id, templateRefId: template.id })
              setConfirm(null)
              await reload()
            } catch (failure) {
              notify(String(failure?.message ?? failure), 'error')
            }
          },
        })
      }

      const parseInput = async (input) => {
        setBusy(`parse-${input.id}`)
        try {
          await callAction('task.input.parse', { taskId: task.id, inputId: input.id })
          notify(t('app.saved'))
          await reload()
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setBusy('')
        }
      }

      // One system dialog per add; the in-page browser is only a fallback for
      // platforms without a native one.
      const chooseFile = useCallback(async (mode, kind) => {
        setAddBusy(true)
        try {
          const chosen = await pickNativeFile(mode)
          if (chosen === null) return
          await (mode === 'template' ? addTemplateByPath(chosen) : addInputByPath(chosen, kind))
        } catch (failure) {
          if (failure?.unavailable === true) {
            setPicker(mode === 'template' ? { mode } : { mode, kind })
            return
          }
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setAddBusy(false)
        }
      }, [addTemplateByPath, addInputByPath, notify])

      /**
       * Ask the Host to reveal this task's folder in Explorer. The generated files
       * live under the DSH profile, not in a download folder, so without this the
       * only way to reach them was to copy the path out of the Settings card.
       */
      const openTaskDirectory = async () => {
        setBusy('open-dir')
        try {
          await callAction('task.openDir', { taskId: task.id })
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setBusy('')
        }
      }

      const parseAll = async () => {
        setBusy('parse-all')
        try {
          const result = await callAction('task.input.parseAll', { taskId: task.id })
          const results = Array.isArray(result?.results) ? result.results : []
          const failed = results.filter(item => item?.ok !== true)
          if (failed.length === 0) notify(t('parse.allOk'))
          else notify(fill(t('parse.partial'), { ok: results.length - failed.length, failed: failed.length }), 'error')
          await reload()
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setBusy('')
        }
      }

      const toggleFormat = async (format) => {
        if (format === (isXlsx ? 'xlsx' : 'docx')) return
        const next = formats.includes(format) ? formats.filter(item => item !== format) : [...formats, format]
        setFormats(next)
        try {
          await callAction('task.update', { taskId: task.id, formats: next })
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }

      const saveIntent = async () => {
        setBusy('intent')
        try {
          await callAction('task.update', { taskId: task.id, intent })
          notify(t('detail.intentSaved'))
          await reload()
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setBusy('')
        }
      }

      const changeProfile = async (profileId) => {
        setBusy('profile')
        try {
          await callAction('task.update', { taskId: task.id, profileId })
          notify(t('detail.savedProfile'))
          await reload()
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setBusy('')
        }
      }

      const generate = async () => {
        if (!task.profileId) { notify(t('gen.needProfile'), 'error'); return }
        setBusy('generate')
        try {
          await callAction('task.generate', { taskId: task.id, formats: formats.filter(format => availableFormats.includes(format)) })
          notify(t('gen.generating'))
          jumpTo('review')
          await reload()
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setBusy('')
        }
      }

      const cancelJob = async () => {
        if (!shownJob?.id) return
        try {
          await callAction('job.cancel', { jobId: shownJob.id })
          notify(t('gen.cancelled'))
          await reload()
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }

      const deleteMark = (mark) => {
        setConfirm({
          title: t('review.deleteMark'),
          body: t('review.deleteConfirm'),
          danger: true,
          onConfirm: async () => {
            try {
              await callAction('review.mark.delete', { taskId: task.id, markId: mark.id })
              setConfirm(null)
              await reload()
            } catch (failure) {
              notify(String(failure?.message ?? failure), 'error')
            }
          },
        })
      }

      const improveSkill = async () => {
        if (openMarks === 0) { notify(t('review.noMarksForSkill'), 'error'); return }
        setProposing(true)
        try {
          const result = await callAction('review.propose', { taskId: task.id, nodeId: node?.id })
          setProposal(result.proposal)
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setProposing(false)
        }
      }

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 14 } },
        h('div', { className: 'ff-detail-head' },
          h('div', { style: { minWidth: 0 } },
            h('h2', { className: 'ff-detail-title' }, task.name),
            h('div', { className: 'ff-row', style: { marginTop: 4 } },
              h(Badge, { tone: 'brand' }, task.categoryName),
              node === null ? h(Badge, { tone: 'idle' }, t('pane.noTemplateYet')) : h(Badge, { tone: 'idle' }, `v${node.sequence}`),
              h(Badge, { tone: 'idle' }, `${(task.tree?.nodes ?? []).length} ${t('pane.nodes')}`),
              profile ? h(Badge, { tone: 'idle' }, profile.name) : h(Badge, { tone: 'warn' }, t('detail.noProfileTitle')),
              openMarks > 0 ? h(Badge, { tone: 'warn' }, fill(t('review.thisVersion'), { n: openMarks })) : null,
              h('span', { className: 'ff-small ff-muted' }, formatTime(task.updatedAt)))),
          h('div', { className: 'ff-row' },
            h(Button, { variant: 'ghost', size: 'sm', icon: 'edit', onClick: () => setEditing(true) }, t('app.edit')),
            h(Button, {
              variant: 'ghost',
              size: 'sm',
              onClick: () => setConfirm({
                title: t('app.delete'),
                body: t('tasks.deleteConfirm'),
                danger: true,
                onConfirm: async () => {
                  try {
                    await callAction('task.delete', { taskId: task.id })
                    setConfirm(null)
                    await reload()
                  } catch (failure) {
                    notify(String(failure?.message ?? failure), 'error')
                  }
                },
              }),
            }, t('app.delete')))),

        h('div', { className: 'ff-anchor-nav', role: 'tablist', 'aria-label': t('app.task') },
          h('button', {
            type: 'button',
            className: `ff-anchor${view === 'prepare' ? ' is-active' : ''}`,
            onClick: () => jumpTo('prepare'),
          }, h(Icon, { name: 'file', size: 13 }), t('detail.subtabPrepare')),
          h('button', {
            type: 'button',
            className: `ff-anchor${view === 'review' ? ' is-active' : ''}`,
            onClick: () => jumpTo('review'),
          }, h(Icon, { name: 'layers', size: 13 }), t('detail.subtabReview'),
          openMarks > 0 ? h('span', { className: 'ff-badge ff-badge-warn' }, openMarks) : null)),

        h('div', { ref: prepareAnchor, className: 'ff-anchor-target' }),

        h(StepCard, {
          tour: 'step-profile',
          index: 1,
          title: t('detail.step1'),
          desc: t('detail.step1Desc'),
          done: profile !== null,
          t,
          actions: [
            h(Button, { key: 'manage', variant: 'ghost', size: 'sm', onClick: goProfiles }, t('detail.manageProfiles')),
            h(Button, { key: 'new', variant: 'ghost', size: 'sm', icon: 'plus', onClick: () => openProfileEditor(null) }, t('profiles.add')),
          ],
        },
        profiles.length === 0
          ? h(EmptyState, {
            title: t('detail.noProfileTitle'),
            body: t('detail.noProfileBody'),
            action: h(Button, { variant: 'primary', icon: 'plus', onClick: () => openProfileEditor(null) }, t('profiles.add')),
          })
          : h('div', { className: 'ff-grid', style: { gridTemplateColumns: 'minmax(220px,320px) minmax(0,1fr)' } },
            h(Field, { label: t('detail.step1') },
              h('select', { className: 'ff-select', value: task.profileId ?? '', disabled: busy === 'profile', onChange: event => changeProfile(event.target.value) },
                h('option', { value: '' }, '—'),
                profiles.map(item => h('option', { key: item.id, value: item.id }, item.name)))),
            profile === null ? null : h('div', { className: 'ff-note' },
              h('div', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, profile.name),
              h('div', null, [profile.role, profile.organization].filter(Boolean).join(' · ') || t('app.none')),
              profile.background ? h('div', { style: { marginTop: 4 } }, profile.background) : null,
              profile.style ? h('div', { style: { marginTop: 4 } }, `${t('profiles.style')}：${profile.style}`) : null))),

        h(StepCard, {
          tour: 'step-template',
          index: 2,
          title: t('detail.step2'),
          desc: t('detail.step2Desc'),
          done: templates.length > 0 || requirements.length > 0,
          t,
        },
        h(TemplateSection, {
          templates,
          t,
          onAdd: () => chooseFile('template'),
          onInspect: template => setInspectingTemplate(template),
          onPrimary: makePrimary,
          onRemove: removeTemplate,
        }),
        h(InputSection, {
          tour: 'step-requirement',
          title: t('detail.requirements'),
          empty: t('detail.noRequirementBody'),
          inputs: requirements,
          t,
          busy,
          onAdd: () => chooseFile('input', 'requirement'),
          onPaste: () => setPasteKind('requirement'),
          onParse: parseInput,
          onView: input => setParsedInput(input),
          onRemove: input => setConfirm({
            title: t('detail.remove'),
            body: input.name,
            danger: true,
            onConfirm: async () => {
              try {
                await callAction('task.input.remove', { taskId: task.id, inputId: input.id })
                setConfirm(null)
                await reload()
              } catch (failure) {
                notify(String(failure?.message ?? failure), 'error')
              }
            },
          }),
        }),
        h(InputSection, {
          tour: 'step-reference',
          title: t('detail.references'),
          empty: t('detail.noReferenceBody'),
          inputs: references,
          t,
          busy,
          onAdd: () => chooseFile('input', 'reference'),
          onPaste: () => setPasteKind('reference'),
          onParse: parseInput,
          onView: input => setParsedInput(input),
          onRemove: input => setConfirm({
            title: t('detail.remove'),
            body: input.name,
            danger: true,
            onConfirm: async () => {
              try {
                await callAction('task.input.remove', { taskId: task.id, inputId: input.id })
                setConfirm(null)
                await reload()
              } catch (failure) {
                notify(String(failure?.message ?? failure), 'error')
              }
            },
          }),
        }),
        requirements.length > 0 ? h(ParseAllRow, { t, busy, onParseAll: parseAll }) : null),

        h(StepCard, {
          tour: 'step-intent',
          index: 3,
          title: t('detail.step3'),
          desc: t('detail.step3Desc'),
          done: intentDirty === false && (intent.text !== '' || intent.principles !== '' || intent.notes !== ''),
          t,
          actions: [h(Button, { key: 'save', variant: 'ghost', size: 'sm', icon: 'check', disabled: busy === 'intent' || !intentDirty, onClick: saveIntent }, t('detail.saveIntent'))],
        },
        h('div', { className: 'ff-grid' },
          h(Field, { label: t('detail.intent') },
            h('textarea', {
              className: 'ff-textarea',
              style: { minHeight: 92 },
              value: intent.text,
              placeholder: t('detail.intentPlaceholder'),
              onChange: event => setIntent(previous => ({ ...previous, text: event.target.value })),
            })),
          h('div', { className: 'ff-grid ff-grid-2' },
            h(Field, { label: t('detail.principles') },
              h('textarea', {
                className: 'ff-textarea',
                style: { minHeight: 70 },
                value: intent.principles,
                onChange: event => setIntent(previous => ({ ...previous, principles: event.target.value })),
              })),
            h(Field, { label: t('detail.notes') },
              h('textarea', {
                className: 'ff-textarea',
                style: { minHeight: 70 },
                value: intent.notes,
                onChange: event => setIntent(previous => ({ ...previous, notes: event.target.value })),
              }))),
          intentDirty ? h('div', { className: 'ff-row' }, h(Badge, { tone: 'warn' }, t('detail.intentDirty'))) : null)),

        h(StepCard, {
          tour: 'step-generate',
          index: 4,
          title: t('detail.step4'),
          desc: isXlsx ? t('detail.step4DescXlsx') : t('detail.step4Desc'),
          done: node !== null,
          t,
          actions: [
            h(Button, {
              key: 'open-dir',
              variant: 'ghost',
              size: 'sm',
              icon: 'folder',
              title: t('gen.openDirHint'),
              'aria-label': t('gen.openDir'),
              disabled: busy === 'open-dir',
              onClick: openTaskDirectory,
            }, busy === 'open-dir' ? h(Spinner) : null, t('gen.openDir')),
          ],
        },
        h('div', { className: 'ff-row' },
          h('span', { className: 'ff-label' }, t('gen.formats')),
          availableFormats.map(format => h('label', { key: format, className: 'ff-check' },
            h('input', {
              type: 'checkbox',
              checked: formats.includes(format) || format === (isXlsx ? 'xlsx' : 'docx'),
              disabled: format === (isXlsx ? 'xlsx' : 'docx'),
              onChange: () => toggleFormat(format),
            }),
            t(`gen.${format}`)))),
        h('div', { className: 'ff-row' },
          h(Button, { variant: 'primary', size: 'lg', icon: 'sparkles', disabled: running || busy === 'generate', onClick: generate },
            busy === 'generate' ? h(Spinner) : null, running ? t('gen.generating') : t('gen.button')),
          running ? h(Button, { variant: 'ghost', onClick: cancelJob }, t('gen.cancel')) : null,
          h('span', { className: 'ff-hint' }, t('gen.hint'))),
        profile === null ? h('div', { className: 'ff-note ff-note-warn' }, t('gen.needProfileHint')) : null,
        node === null ? h('div', { className: 'ff-note' }, t('detail.noTemplateBody')) : null,
        shownJob !== null ? h('div', { className: 'ff-note' + (shownJob.status === 'error' ? ' ff-note-error' : shownJob.status === 'done' ? ' ff-note-success' : ''), 'aria-live': 'polite' },
          h('div', { className: 'ff-row' },
            h('strong', null, shownJob.status === 'running' ? t('gen.generating') : shownJob.status === 'done' ? t('gen.ready') : shownJob.status === 'cancelled' ? t('gen.cancelled') : t('gen.failed')),
            h('span', { className: 'ff-small ff-muted' }, shownJob.stage ?? ''),
            shownJob.status === 'running' ? h('span', { className: 'ff-small ff-muted' }, fill(t('gen.progress'), { n: jobProgress })) : null),
          running ? h('div', { className: 'ff-progress', style: { marginTop: 6 } }, h('div', { className: 'ff-progress-bar', style: { width: `${jobProgress}%` } })) : null,
          shownJob.error ? h('div', { className: 'ff-small', style: { marginTop: 4 } }, `${t('gen.failedDetail')}：${shownJob.error}`) : null) : null),

        h('div', { ref: reviewAnchor, className: 'ff-anchor-target' }),

        h('section', { className: 'ff-card' },
          h('div', { className: 'ff-card-head' },
            h('div', null,
              h('h3', { className: 'ff-card-title' }, t('review.title')),
              h('div', { className: 'ff-card-desc' }, t('review.desc')))),
          node === null
            ? h('div', { className: 'ff-hint' }, t('review.noPreviewBody'))
            : h(MarksPanel, {
              t,
              marks: task.marks ?? [],
              allMarkCount: task.allMarkCount ?? 0,
              selectedMarkId,
              onSelectMark,
              onDelete: deleteMark,
              onImprove: improveSkill,
              proposing,
            })),

        h('details', { className: 'ff-details' },
          h('summary', null, t('history.title'), ` · ${(task.history ?? []).length}`),
          h('div', { className: 'ff-list', style: { marginTop: 8 } },
            (task.history ?? []).map((entry, index) => h('div', { key: index, className: 'ff-row', style: { alignItems: 'flex-start' } },
              h('span', { className: 'ff-small ff-muted', style: { minWidth: 130 } }, formatTime(entry.at)),
              h('span', { className: 'ff-small' }, entry.detail ?? entry.action))))),

        editing ? h(TaskSettingsModal, {
          task,
          state,
          t,
          notify,
          onClose: () => setEditing(false),
          onSaved: reload,
        }) : null,
        pasteKind !== null ? h(PasteInputModal, {
          kind: pasteKind,
          taskId: task.id,
          t,
          notify,
          onClose: () => setPasteKind(null),
          onSaved: async () => { setPasteKind(null); notify(t('app.saved')); await reload() },
        }) : null,
        parsedInput !== null ? h(ParsedModal, { input: parsedInput, t, onClose: () => setParsedInput(null) }) : null,
        addBusy ? h('div', { className: 'ff-hint' }, h(Spinner, { label: t('picker.reading') })) : null,
        picker !== null ? h(FilePickerModal, {
          mode: picker.mode,
          kind: picker.kind,
          t,
          uiWorkspace,
          onClose: () => setPicker(null),
          onConfirm: picker.mode === 'template'
            ? addTemplateByPath
            : (target) => addInputByPath(target, picker.kind),
        }) : null,
        inspectingTemplate !== null ? h(TemplateInspectModal, {
          taskId: task.id,
          template: inspectingTemplate,
          t,
          onClose: () => setInspectingTemplate(null),
        }) : null,
        confirm !== null ? h(ConfirmModal, {
          title: confirm.title,
          body: confirm.body,
          danger: confirm.danger,
          busy: false,
          onConfirm: confirm.onConfirm,
          onClose: () => setConfirm(null),
          t,
        }) : null,
        proposal !== null ? h(ProposalModal, {
          proposal,
          task,
          state,
          t,
          onClose: () => setProposal(null),
          onApplied: async (result) => {
            setProposal(null)
            notify(fill(t('review.applied'), { n: result.skillVersion }))
            await reload()
          },
        }) : null)
    }

    function PdfPreviewModal({ file, t, onClose }) {
      if (file === null || file === undefined) return null
      return h(Modal, {
        title: `${t('ver.pdfPreview')} · ${file.name}`,
        onClose,
        size: 'wide',
        footer: h(Button, { variant: 'soft', onClick: onClose }, t('app.close')),
      },
      h('iframe', {
        src: fileUrl(file.id, true),
        title: file.name,
        style: { width: '100%', height: '72vh', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8, background: 'var(--dsw-alias-bg-base)' },
      }),
      h('div', { className: 'ff-hint' }, t('review.pdfHint')))
    }

    function offsetInBlock(root, node, offset) {
      let total = 0
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      let current = walker.nextNode()
      while (current !== null) {
        if (current === node) return total + offset
        total += (current.nodeValue ?? '').length
        current = walker.nextNode()
      }
      return total
    }

    function renderMarked(text, marks, t, onSelectMark, selectedMarkId) {
      if (!Array.isArray(marks) || marks.length === 0) return text
      const sorted = [...marks].filter(mark => mark.end > mark.start).sort((a, b) => a.start - b.start)
      const output = []
      let position = 0
      for (const mark of sorted) {
        const start = Math.max(position, Math.min(text.length, Number(mark.start) || 0))
        const end = Math.min(text.length, Math.max(start, Number(mark.end) || 0))
        if (start > position) output.push(text.slice(position, start))
        if (end > start) {
          const label = t(`mark.${mark.category}`)
          output.push(h('span', {
            key: mark.id,
            className: `ff-hl ff-hl-${categoryTone(mark.category)}${mark.id === selectedMarkId ? ' is-selected' : ''}`,
            title: mark.note ? `${label}：${mark.note}` : label,
            onClick: (event) => { event.stopPropagation(); onSelectMark?.(mark.id) },
          }, text.slice(start, end)))
        }
        position = Math.max(position, end)
      }
      if (position < text.length) output.push(text.slice(position))
      return output
    }

    function PreviewPane({ preview, marks, files, t, version, onAddMark, selectedMarkId, onSelectMark, notify, readOnly }) {
      const [pdfFile, setPdfFile] = useState(null)
      const [sheetIndex, setSheetIndex] = useState(0)
      const [selection, setSelection] = useState(null)
      const [category, setCategory] = useState(null)
      const [note, setNote] = useState('')
      const [saving, setSaving] = useState(false)
      const [saveError, setSaveError] = useState('')
      const containerRef = useRef(null)
      const popupRef = useRef(null)

      useEffect(() => {
        setSelection(null)
        setCategory(null)
        setNote('')
        setSaveError('')
        setSheetIndex(0)
      }, [version.id])

      // The fixed-position popup must not drift away from its quote.
      useEffect(() => {
        if (selection === null) return undefined
        const close = () => setSelection(null)
        window.addEventListener('scroll', close, true)
        window.addEventListener('resize', close)
        return () => {
          window.removeEventListener('scroll', close, true)
          window.removeEventListener('resize', close)
        }
      }, [selection])

      useEffect(() => {
        if (selection === null || category === null) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') { setSelection(null); setCategory(null) }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [selection, category])

      useEffect(() => {
        if (selection === null) return undefined
        const onDown = (event) => {
          if (popupRef.current !== null && popupRef.current.contains(event.target)) return
          if (containerRef.current !== null && containerRef.current.contains(event.target)) return
          setSelection(null)
        }
        document.addEventListener('mousedown', onDown)
        return () => document.removeEventListener('mousedown', onDown)
      }, [selection])

      const marksFor = (blockId) => (marks ?? []).filter(mark => mark.blockId === blockId)
      const markContext = { t, onSelectMark, selectedMarkId }
      const sheet = preview?.kind === 'xlsx' ? (preview.sheets ?? [])[Math.min(sheetIndex, Math.max(0, (preview.sheets ?? []).length - 1))] : null

      const captureSelection = () => {
        if (readOnly === true) return
        if (preview === null || preview.kind === 'none') return
        const selectionValue = window.getSelection()
        if (selectionValue === null || selectionValue.isCollapsed || selectionValue.rangeCount === 0) return
        const range = selectionValue.getRangeAt(0)
        const startNode = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer
        const endNode = range.endContainer.nodeType === 3 ? range.endContainer.parentElement : range.endContainer
        const startBlock = startNode?.closest?.('[data-block-id]')
        const endBlock = endNode?.closest?.('[data-block-id]')
        if (!startBlock || !endBlock) return
        if (startBlock !== endBlock) {
          notify?.(t('mark.multiBlock'), 'error')
          return
        }
        const blockId = startBlock.getAttribute('data-block-id')
        const text = startBlock.textContent ?? ''
        const rawQuote = range.toString()
        let start = range.startContainer.nodeType === 3 ? offsetInBlock(startBlock, range.startContainer, range.startOffset) : text.indexOf(rawQuote)
        if (!Number.isFinite(start) || start < 0) start = text.indexOf(rawQuote)
        let end = range.endContainer.nodeType === 3 ? offsetInBlock(startBlock, range.endContainer, range.endOffset) : start + rawQuote.length
        if (!Number.isFinite(end) || end <= start) end = start + rawQuote.length
        start = Math.max(0, Math.min(text.length, start))
        end = Math.max(start, Math.min(text.length, end))
        if (end <= start) return
        const quote = text.slice(start, end)
        const rect = range.getBoundingClientRect()
        const below = rect.top < 260
        setSelection({
          blockId,
          start,
          end,
          quote,
          left: Math.max(160, Math.min(window.innerWidth - 160, rect.left + rect.width / 2)),
          top: below ? rect.bottom + 8 : rect.top - 8,
          below,
        })
        setCategory(null)
        setNote('')
        setSaveError('')
      }

      const saveMark = async () => {
        if (selection === null || category === null) return
        setSaving(true)
        setSaveError('')
        try {
          const result = await onAddMark({
            blockId: selection.blockId,
            start: selection.start,
            end: selection.end,
            quote: selection.quote,
            category,
            note,
          })
          if (result?.ok === false) {
            setSaveError(result.error ?? t('app.failed'))
            return
          }
          setSelection(null)
          setCategory(null)
          setNote('')
          window.getSelection()?.removeAllRanges()
        } finally {
          setSaving(false)
        }
      }

      const renderDocxBlock = (block) => {
        if (block.type === 'pageBreak') return h('div', { key: block.id, className: 'ff-page-break' }, '—')
        if (block.type === 'table') {
          const rows = block.rows ?? []
          return h('table', { key: block.id },
            rows.map((row, rowIndex) => h('tr', { key: rowIndex },
              row.map(cell => {
                const Tag = block.header === true && rowIndex === 0 ? 'th' : 'td'
                return h(Tag, { key: cell.id, 'data-block-id': cell.id, className: 'ff-block' },
                  renderMarked(String(cell.text ?? ''), marksFor(cell.id), t, onSelectMark, selectedMarkId))
              }))))
        }
        const className = block.type === 'title' ? 'ff-p-title' : block.type === 'heading' ? `ff-p-h${Math.min(3, block.level ?? 1)}` : block.type === 'quote' ? 'ff-p-quote' : block.type === 'note' ? 'ff-p-note' : 'ff-p-p'
        return h('div', { key: block.id, className: `ff-block ${className}`, 'data-block-id': block.id, style: block.align === 'center' ? { textAlign: 'center', textIndent: 0 } : block.align === 'right' ? { textAlign: 'right', textIndent: 0 } : block.align === 'justify' ? { textAlign: 'justify' } : undefined },
          String(block.text ?? '').trim() === ''
            ? '\u00a0'
            : renderMarked(String(block.text ?? ''), marksFor(block.id), t, onSelectMark, selectedMarkId))
      }

      const renderXlsxSheet = () => {
        if (sheet === null) return h('div', { className: 'ff-hint' }, t('app.none'))
        const blocks = Array.isArray(sheet.blocks) ? sheet.blocks : []
        let rows = blocks.map(row => row.cells ?? [])
        if (rows.length === 0) {
          rows = (sheet.rows ?? []).map((row, rowIndex) => (row ?? []).map((cell, colIndex) => ({
            id: `s${sheet.index}-r${rowIndex}-c${colIndex}`,
            ref: cell?.ref ?? '',
            text: cell?.value ?? '',
            header: false,
          })))
        }
        return h('div', null,
          (preview.sheets ?? []).length > 1 ? h('div', { className: 'ff-sheet-tabs', role: 'tablist', 'aria-label': t('xlsx.sheets') },
            (preview.sheets ?? []).map((item, index) => h('button', {
              key: item.name ?? index,
              type: 'button',
              role: 'tab',
              'aria-selected': index === sheetIndex,
              className: `ff-sheet-tab${index === sheetIndex ? ' is-active' : ''}`,
              onClick: () => setSheetIndex(index),
            }, h(Icon, { name: 'layers', size: 11 }), item.name))) : null,
          // Name the sheet in words as well as tabs: a bare table below a tab strip
          // reads as one continuous sheet, which is exactly the confusion here.
          h('div', { className: 'ff-sheet-label' },
            fill(t('xlsx.sheetOf'), {
              index: sheetIndex + 1,
              total: (preview.sheets ?? []).length,
              name: sheet.name ?? '',
            }),
            (sheet.rowCount ?? 0) > 0
              ? h('span', { className: 'ff-small ff-muted' }, ` · ${sheet.rowCount} 行 × ${sheet.colCount} 列`)
              : null),
          h('table', { className: 'ff-grid' },
            h('tbody', null, rows.map((row, rowIndex) => h('tr', { key: rowIndex },
              row.map((cell, colIndex) => {
                if (cell === null || cell === undefined) return h('td', { key: colIndex })
                const id = cell.id ?? `s${sheet.index}-r${rowIndex}-c${colIndex}`
                const header = cell.header === true || (blocks[rowIndex]?.header === true)
                const Tag = header ? 'th' : 'td'
                return h(Tag, { key: id, 'data-block-id': id, className: 'ff-block' },
                  renderMarked(String(cell.text ?? cell.value ?? ''), marksFor(id), t, onSelectMark, selectedMarkId))
              }))))))
      }

      const hasContent = preview !== null && (preview.kind === 'docx' ? (preview.blocks ?? []).length > 0 : preview.kind === 'xlsx' ? (preview.sheets ?? []).length > 0 : String(preview.text ?? '') !== '')
      return h('div', { className: 'ff-preview-stack' },
        h('div', { className: 'ff-preview-wrap' },
          h('div', { className: 'ff-preview-toolbar' },
            h(Badge, { tone: 'idle' }, (preview?.kind ?? 'none').toUpperCase()),
            h('span', { className: 'ff-small ff-muted' }, `v${version.number}`),
            version.mode ? h(Badge, { tone: 'brand' }, t(`mode.${version.mode}`)) : null,
            h('span', { className: 'ff-spacer' }),
            readOnly === true ? null : h(Button, { variant: 'ghost', size: 'sm', icon: 'sparkles', onClick: captureSelection, title: t('mark.keyboardHint') }, t('mark.markSelection')),
            (files ?? []).some(file => file.format === 'pdf')
              ? h(Button, { variant: 'ghost', size: 'sm', icon: 'eye', onClick: () => setPdfFile((files ?? []).find(file => file.format === 'pdf')) }, t('ver.pdfPreview'))
              : null),
          h('div', { className: 'ff-preview-body', ref: containerRef, onMouseUp: captureSelection },
            !hasContent
              ? h(EmptyState, { title: t('review.noPreview'), body: t('review.noPreviewBody'), icon: 'eye' })
              : preview.kind === 'docx'
                ? h('div', { className: 'ff-preview-doc' }, (preview.blocks ?? []).map(renderDocxBlock))
                : preview.kind === 'xlsx'
                  ? h('div', { className: 'ff-preview-doc' }, renderXlsxSheet())
                  : h('div', { className: 'ff-preview-doc' },
                    h('div', { className: 'ff-hint', style: { marginBottom: 8 } }, t('review.textPreview')),
                    preview.warning ? h('div', { className: 'ff-note ff-note-warn', style: { marginBottom: 8 } }, preview.warning) : null,
                    h('div', { className: 'ff-block', 'data-block-id': 'text', style: { whiteSpace: 'pre-wrap', textIndent: 0 } },
                      renderMarked(String(preview.text ?? ''), marksFor('text'), t, onSelectMark, selectedMarkId)))),
          preview?.warning && preview.kind !== 'text' ? h('div', { className: 'ff-note ff-note-warn', style: { margin: '0 10px 10px' } }, preview.warning) : null),
        selection !== null ? h('div', {
          ref: popupRef,
          className: 'ff-markbar',
          role: 'dialog',
          'aria-label': t('review.markTitle'),
          style: { left: selection.left, top: selection.top, transform: selection.below ? 'translate(-50%,0)' : 'translate(-50%,-100%)' },
          onMouseDown: event => event.stopPropagation(),
        },
        h('div', { className: 'ff-markbar-title' }, category === null ? t('review.selectCategory') : t('review.markTitle')),
        h('div', { className: 'ff-markbar-quote' }, selection.quote || '…'),
        category === null
          ? h('div', { className: 'ff-markbar-cats' },
            ['info-error', 'needs-work', 'delete', 'format', 'table', 'image', 'missing', 'other'].map(id => h('button', {
              key: id,
              type: 'button',
              className: 'ff-markbar-cat',
              onClick: () => setCategory(id),
            }, h('span', { style: { width: 7, height: 7, borderRadius: 99, background: `var(--dsw-alias-state-${categoryTone(id) === 'error' ? 'error' : categoryTone(id) === 'warn' ? 'warn' : categoryTone(id) === 'info' ? 'idle' : 'idle'}-primary)` } }), t(`mark.${id}`))))
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
            h('div', { className: 'ff-markbar-cats' },
              ['info-error', 'needs-work', 'delete', 'format', 'table', 'image', 'missing', 'other'].map(id => h('button', {
                key: id,
                type: 'button',
                className: `ff-markbar-cat${category === id ? ' is-active' : ''}`,
                onClick: () => setCategory(id),
              }, t(`mark.${id}`)))),
            h('textarea', {
              className: 'ff-textarea',
              style: { minHeight: 54, fontSize: 12 },
              value: note,
              placeholder: t('review.notePlaceholder'),
              onChange: event => setNote(event.target.value),
              autoFocus: true,
            }),
            h('div', { className: 'ff-markbar-row' },
              h(Button, { variant: 'ghost', size: 'sm', onClick: () => setSelection(null) }, t('app.cancel')),
              h(Button, { variant: 'primary', size: 'sm', disabled: saving, onClick: saveMark }, saving ? h(Spinner) : null, t('review.saveMark'))),
            saveError !== '' ? h('div', { className: 'ff-note ff-note-error', style: { fontSize: 11.5 } }, saveError) : null)) : null,
        pdfFile !== null ? h(PdfPreviewModal, { file: pdfFile, t, onClose: () => setPdfFile(null) }) : null)
    }

    function MarksPanel({ t, marks, allMarkCount, selectedMarkId, onSelectMark, onDelete, onImprove, proposing }) {
      const openMarks = marks.filter(mark => mark.status !== 'absorbed')
      const absorbed = marks.filter(mark => mark.status === 'absorbed')
      const locate = (mark) => {
        onSelectMark?.(mark.id)
        const element = document.querySelector(`[data-block-id="${mark.blockId.replace(/"/g, '\\"')}"]`)
        if (element !== null) element.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
      return h('div', { className: 'ff-marks-panel' },
        h('div', { className: 'ff-card', style: { padding: 12 } },
          h('div', { className: 'ff-row', style: { justifyContent: 'space-between' } },
            h('div', { className: 'ff-card-title' }, t('review.marks'), h('span', { className: 'ff-badge ff-badge-idle' }, marks.length)),
            openMarks.length > 0 ? h(Badge, { tone: 'warn' }, `${openMarks.length} ${t('review.open')}`) : h(Badge, { tone: 'success' }, t('review.absorbed'))),
          h('div', { className: 'ff-small ff-muted', style: { marginTop: 4 } }, `${fill(t('review.thisVersion'), { n: marks.length })} · ${fill(t('review.allVersions'), { n: allMarkCount ?? marks.length })} · ${t('review.absorbed')} ${absorbed.length}`),
          h('div', { style: { marginTop: 8 } },
            h(Button, { variant: 'soft', size: 'sm', icon: 'sparkles', disabled: proposing || openMarks.length === 0, onClick: onImprove }, proposing ? h(Spinner, { label: t('review.improving') }) : `${t('review.improveSkill')}（${openMarks.length}）`))),
        marks.length === 0
          ? h('div', { className: 'ff-empty', style: { padding: '18px 12px' } },
            h('strong', null, t('review.noMarks')),
            h('div', { className: 'ff-hint' }, t('review.noMarksBody')))
          : h('div', { className: 'ff-marks-list' },
            marks.map(mark => h('div', { key: mark.id, className: `ff-mark-card${mark.id === selectedMarkId ? ' is-selected' : ''}` },
              h('div', { className: 'ff-mark-head' },
                h(Badge, { tone: categoryTone(mark.category) }, t(`mark.${mark.category}`)),
                h('span', { className: 'ff-spacer' }),
                mark.status === 'absorbed' ? h(Badge, { tone: 'success' }, t('review.absorbed')) : null),
              h('div', { className: 'ff-mark-quote' }, mark.quote || '…'),
              mark.note ? h('div', { className: 'ff-mark-note' }, mark.note) : null,
              h('div', { className: 'ff-mark-actions' },
                h(Button, { variant: 'ghost', size: 'sm', onClick: () => locate(mark) }, t('review.locate')),
                h(Button, { variant: 'ghost', size: 'sm', onClick: () => onDelete(mark) }, t('review.deleteMark')))))),
        h('div', { className: 'ff-hint' }, t('review.selectHint')))
    }

    function ProposalModal({ proposal, task, state, t, onClose, onApplied }) {
      const [content, setContent] = useState(proposal.content)
      const [summary, setSummary] = useState(proposal.summary)
      const [showCurrent, setShowCurrent] = useState(false)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const skill = (state.skills ?? []).find(item => item.id === proposal.skillId)
      const currentVersion = skill?.current?.version ?? 1
      const target = fill(t('review.skillTarget'), {
        name: skill?.name ?? proposal.skillId,
        next: currentVersion + 1,
        current: currentVersion,
      })
      const apply = async () => {
        setBusy(true)
        setError('')
        try {
          const result = await callAction('review.apply', {
            taskId: task.id,
            proposalId: proposal.id,
            content,
            changelog: summary,
          })
          onApplied(result)
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy(false)
        }
      }
      return h(Modal, {
        title: t('review.proposalTitle'),
        subtitle: `${t('review.proposalDesc')} · ${target}`,
        onClose,
        size: 'wide',
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, { key: 'apply', variant: 'primary', disabled: busy, onClick: apply }, busy ? h(Spinner) : h(Icon, { name: 'sparkles', size: 13 }), t('review.apply')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      h('div', { className: 'ff-note' },
        h('div', { className: 'ff-row' },
          h(Icon, { name: 'layers', size: 13 }),
          h('span', null, target),
          h('span', { className: 'ff-spacer' }),
          h(Button, { variant: 'ghost', size: 'sm', onClick: () => setShowCurrent(value => !value) }, showCurrent ? t('review.hideCurrent') : t('review.showCurrent')))),
      showCurrent
        ? h('pre', { className: 'ff-pre', style: { maxHeight: 240 } }, skill?.current?.content ?? t('app.none'))
        : null,
      h(Field, { label: t('review.proposalSummary') }, h('input', { className: 'ff-input', value: summary, onChange: event => setSummary(event.target.value) })),
      h(Field, { label: t('review.proposalContent') }, h('textarea', { className: 'ff-textarea', style: { minHeight: 380, fontFamily: 'ui-monospace,Consolas,monospace', fontSize: 12.5 }, value: content, onChange: event => setContent(event.target.value) })),
      h('div', { className: 'ff-hint' }, t('review.applyHint')))
    }

        const TEMPLATE_EXTENSIONS = ['docx', 'xlsx']
    const INPUT_EXTENSIONS = ['docx', 'xlsx', 'pdf', 'txt', 'md', 'csv', 'json', 'html', 'htm', 'rtf', 'doc']
    /**
     * Ask the operating system for one file. Returns the absolute path, or null
     * when the user closed the dialog. Throws with `unavailable` set when this
     * platform cannot show a native dialog, so callers can fall back.
     */
    async function pickNativeFile(kind) {
      const result = await callAction('file.pick', { kind })
      if (result?.ok === true && typeof result.path === 'string') return result.path
      if (result?.canceled === true) return null
      const error = new Error(String(result?.error ?? '无法打开文件选择窗口'))
      error.unavailable = result?.unavailable === true
      throw error
    }

    const PROFILE_EXTENSIONS = ['json']
    const RECOGNIZE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'bmp', 'webp', 'gif', 'tif', 'tiff', 'pdf', 'doc', 'docx', 'xlsx', 'rtf', 'txt', 'md', 'html', 'htm']

    /**
     * In-page file picker. Nothing is uploaded: the user browses their own disk,
     * and the chosen absolute path is all the task keeps.
     */
    function FilePickerModal({ mode, kind, t, uiWorkspace, onClose, onConfirm }) {
      const allowed = mode === 'template'
        ? TEMPLATE_EXTENSIONS
        : (mode === 'recognize' ? RECOGNIZE_EXTENSIONS : (mode === 'profile' ? PROFILE_EXTENSIONS : INPUT_EXTENSIONS))
      const [listing, setListing] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [selected, setSelected] = useState('')
      const [manualPath, setManualPath] = useState('')
      const [inspection, setInspection] = useState(null)
      const [inspecting, setInspecting] = useState(false)
      const [busy, setBusy] = useState(false)

      const loadDirectory = useCallback(async (target) => {
        setLoading(true)
        setError('')
        try {
          const result = await callAction('dir.list', { path: target ?? '' })
          setListing(result)
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setLoading(false)
        }
      }, [])

      useEffect(() => {
        // Straight to a listing: this browser is the fallback path, so asking for
        // a folder first would just repeat the step it exists to replace.
        let alive = true
        ;(async () => {
          if (alive) await loadDirectory('')
        })()
        return () => { alive = false }
      }, [loadDirectory])

      const inspect = async (target) => {
        const value = String(target ?? '').trim()
        if (value === '') { setError(t('picker.pickFileFirst')); return }
        setInspecting(true)
        setError('')
        try {
          const result = await callAction('template.inspect', { path: value })
          setInspection(result)
          setSelected(result.path)
          setManualPath(result.path)
        } catch (failure) {
          setInspection(null)
          setError(String(failure?.message ?? failure))
        } finally {
          setInspecting(false)
        }
      }

      const confirm = async () => {
        const target = manualPath.trim() !== '' ? manualPath.trim() : selected
        if (target === '') { setError(t('picker.pickFileFirst')); return }
        setBusy(true)
        setError('')
        try {
          await onConfirm(target)
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy(false)
        }
      }

      const entries = listing?.entries ?? []
      const directories = entries.filter(entry => entry.isDir)
      const files = entries.filter(entry => !entry.isDir && allowed.includes(entry.ext))
      const title = mode === 'template'
        ? t('picker.templateTitle')
        : (mode === 'recognize' ? t('picker.recognizeTitle') : (mode === 'profile' ? t('profile.importTitle') : t('picker.inputTitle')))

      const entryRow = (entry) => h('button', {
        key: entry.path,
        type: 'button',
        className: `ff-picker-row${selected === entry.path ? ' is-selected' : ''}`,
        onClick: () => {
          if (entry.isDir) {
            loadDirectory(entry.path)
            setSelected('')
            setInspection(null)
            setManualPath('')
          } else if (mode === 'template') {
            inspect(entry.path)
          } else {
            setSelected(entry.path)
            setManualPath(entry.path)
          }
        },
      },
      h(Icon, { name: entry.isDir ? 'folder' : 'file', size: 14 }),
      h('span', { className: 'ff-picker-name' }, entry.name),
      h('span', { className: 'ff-picker-meta' }, entry.isDir ? '' : `${(entry.ext || '').toUpperCase()} · ${formatBytes(entry.size)}`))

      return h(Modal, {
        title,
        subtitle: t('picker.onlyRead'),
        onClose,
        size: 'wide',
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, {
            key: 'ok',
            variant: 'primary',
            disabled: busy || (mode === 'template' && inspection === null) || (mode !== 'template' && manualPath.trim() === ''),
            onClick: confirm,
            icon: 'check',
          }, busy ? h(Spinner) : null, mode === 'template' ? t('picker.confirmTemplate') : t('picker.confirm')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      h('div', { className: 'ff-picker-toolbar' },
        h(Button, { variant: 'ghost', size: 'sm', icon: 'folder', onClick: () => loadDirectory(listing?.home ?? '') }, t('picker.home')),
        h(Button, { variant: 'ghost', size: 'sm', icon: 'arrowLeft', disabled: !listing?.parent, onClick: () => loadDirectory(listing?.parent ?? '') }, t('picker.up')),
        h(Button, { variant: 'ghost', size: 'sm', icon: 'refresh', onClick: () => loadDirectory(listing?.path ?? '') }, t('picker.refresh')),
        h('span', { className: 'ff-picker-path ff-mono' }, listing?.path ?? '')),
      h('div', { className: 'ff-picker-list' },
        loading ? h(Spinner, { label: t('picker.loading') }) : null,
        !loading && directories.length === 0 && files.length === 0
          ? h('div', { className: 'ff-hint', style: { padding: '14px 4px' } }, t('picker.empty'))
          : null,
        !loading ? directories.map(entryRow) : null,
        !loading ? files.map(entryRow) : null),
      inspection !== null ? h('div', { className: 'ff-note ff-note-success' },
        h('div', { className: 'ff-row' },
          h(Icon, { name: 'file', size: 13 }),
          h('strong', null, inspection.name),
          h(Badge, { tone: 'idle' }, inspection.kind === 'xlsx' ? t('picker.kindXlsx') : t('picker.kindDocx')),
          h('span', { className: 'ff-small ff-muted' }, formatBytes(inspection.size)),
          h('span', { className: 'ff-spacer' }),
          h(Badge, { tone: (inspection.placeholders ?? []).length > 0 ? 'brand' : 'warn' }, `${t('picker.placeholders')} ${(inspection.placeholders ?? []).length}`)),
        (inspection.placeholders ?? []).length > 0
          ? h('div', { className: 'ff-chip-list', style: { marginTop: 6 } },
            inspection.placeholders.slice(0, 30).map((item, index) => h('span', { key: index, className: 'ff-chip ff-mono' }, item)))
          : h('div', { className: 'ff-small', style: { marginTop: 4 } }, t('picker.noPlaceholders')),
        (inspection.warnings ?? []).map((warning, index) => h('div', { key: index, className: 'ff-small', style: { marginTop: 4 } }, warning))) : null,
      h('div', { className: 'ff-picker-manual' },
        h('div', { className: 'ff-label' }, t('picker.manual')),
        h('div', { className: 'ff-row' },
          h('input', {
            className: 'ff-input ff-mono',
            value: manualPath,
            placeholder: t('picker.manualPlaceholder'),
            onChange: event => { setManualPath(event.target.value); setSelected(event.target.value); setInspection(null) },
            onKeyDown: event => { if (event.key === 'Enter' && mode === 'template') inspect(event.currentTarget.value) },
          }),
          mode === 'template'
            ? h(Button, { variant: 'soft', size: 'sm', disabled: inspecting, onClick: () => inspect(manualPath) }, inspecting ? h(Spinner) : null, t('picker.inspect'))
            : null)))
    }

    function TemplateInspectModal({ taskId, template, t, onClose }) {
      const [info, setInfo] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      useEffect(() => {
        let alive = true
        callAction('task.template.inspect', { taskId, templateRefId: template.id })
          .then((result) => { if (alive) setInfo(result) })
          .catch((failure) => { if (alive) setError(String(failure?.message ?? failure)) })
          .finally(() => { if (alive) setLoading(false) })
        return () => { alive = false }
      }, [taskId, template.id])
      return h(Modal, {
        title: `${t('templates.view')} · ${template.name}`,
        subtitle: template.path,
        onClose,
        size: 'wide',
        footer: h(Button, { variant: 'soft', onClick: onClose }, t('app.close')),
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      loading ? h(Spinner, { label: t('app.loading') }) : null,
      info !== null ? h('div', null,
        h('div', { className: 'ff-row' },
          h(Badge, { tone: 'brand' }, info.kind === 'xlsx' ? t('picker.kindXlsx') : t('picker.kindDocx')),
          h('span', { className: 'ff-small ff-muted' }, formatBytes(info.size)),
          h('span', { className: 'ff-small ff-muted' }, formatTime(info.updatedAt))),
        (info.placeholders ?? []).length > 0
          ? h('div', null,
            h('div', { className: 'ff-section-title', style: { marginTop: 10 } }, `${t('picker.placeholders')}（${info.placeholders.length}）`),
            h('div', { className: 'ff-chip-list' }, info.placeholders.slice(0, 60).map((item, index) => h('span', { key: index, className: 'ff-chip ff-mono' }, item))))
          : h('div', { className: 'ff-note ff-note-warn', style: { marginTop: 8 } }, t('picker.noPlaceholders')),
        h('div', { className: 'ff-section-title', style: { marginTop: 12 } }, t('picker.preview')),
        h('pre', { className: 'ff-pre' }, info.preview || t('templates.noText'))) : null)
    }


    function ProfileImportModal({ t, uiWorkspace, onClose, onImported, notify }) {
      const [text, setText] = useState('')
      const [path, setPath] = useState('')
      const [picking, setPicking] = useState(false)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [preview, setPreview] = useState(null)

      // A dry run shows what the file contains before anything is created.
      const previewPath = async (target) => {
        const value = String(target ?? '').trim()
        if (value === '') return
        setBusy('preview')
        setError('')
        try {
          const result = await callAction('profile.import', { path: value, dryRun: true })
          setPreview(result)
        } catch (failure) {
          setPreview(null)
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy('')
        }
      }

      const chooseFile = async () => {
        try {
          const chosen = await pickNativeFile('profile')
          if (chosen === null) return
          setPath(chosen)
          setText('')
          await previewPath(chosen)
        } catch (failure) {
          if (failure?.unavailable === true) { setPicking(true); return }
          notify(String(failure?.message ?? failure), 'error')
        }
      }

      const submit = async () => {
        setBusy('import')
        setError('')
        try {
          const result = path.trim() !== ''
            ? await callAction('profile.import', { path: path.trim() })
            : await callAction('profile.import', { json: text })
          await onImported(result)
          onClose()
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy('')
        }
      }

      const canSubmit = busy === '' && (path.trim() !== '' || text.trim() !== '')
      return h(Modal, {
        title: t('profile.importTitle'),
        subtitle: t('profile.importHint'),
        onClose,
        size: 'wide',
        footer: [
          h(Button, { key: 'close', variant: 'ghost', onClick: onClose }, t('app.close')),
          h(Button, { key: 'import', variant: 'primary', icon: 'plus', disabled: !canSubmit, onClick: submit },
            busy === 'import' ? h(Spinner) : null, t('profile.importAction')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      h('section', null,
        h('div', { className: 'ff-section-title' }, t('profile.importFromFile')),
        h('div', { className: 'ff-row' },
          h('input', {
            className: 'ff-input ff-mono',
            style: { flex: 1 },
            value: path,
            placeholder: t('profile.importPathPlaceholder'),
            onChange: event => { setPath(event.target.value); setPreview(null) },
            onBlur: event => { if (event.target.value.trim() !== '') previewPath(event.target.value) },
          }),
          h(Button, { variant: 'soft', size: 'sm', icon: 'folder', onClick: chooseFile }, t('app.browse')),
          h(Button, { variant: 'ghost', size: 'sm', icon: 'eye', disabled: busy !== '' || path.trim() === '', onClick: () => previewPath(path) }, t('profile.importPreview'))),
        h('div', { className: 'ff-hint', style: { marginTop: 4 } }, t('profile.importFileHint')),
        busy === 'preview' ? h(Spinner, { label: t('app.loading') }) : null,
        preview !== null
          ? h('div', { className: 'ff-note ff-note-success' },
            h('div', { className: 'ff-row' }, h(Icon, { name: 'check', size: 12 }), h('strong', null, fill(t('profile.importPreviewCount'), { n: preview.count }))),
            h('ul', { className: 'ff-privacy-list', style: { marginTop: 4 } },
              (preview.profiles ?? []).map((profile, index) => h('li', { key: index }, `${profile.name}${profile.role ? ` · ${profile.role}` : ''}`))))
          : null),
      h('section', null,
        h('div', { className: 'ff-section-title' }, t('profile.importPaste')),
        h('textarea', {
          className: 'ff-textarea ff-mono',
          style: { minHeight: 150, fontSize: 12 },
          value: text,
          placeholder: t('profile.importPastePlaceholder'),
          onChange: event => { setText(event.target.value); if (event.target.value.trim() !== '') setPath('') },
        })),
      h('details', { className: 'ff-details' },
        h('summary', null, t('profile.formatTitle')),
        h('pre', { className: 'ff-pre' }, t('profile.formatExample'))),
      picking ? h(FilePickerModal, {
        mode: 'profile',
        t,
        uiWorkspace,
        onClose: () => setPicking(false),
        onConfirm: async (chosen) => {
          setPicking(false)
          setPath(chosen)
          setText('')
          await previewPath(chosen)
        },
      }) : null)
    }

    function ProfileDuplicateModal({ profile, t, onClose, onDone }) {
      const [name, setName] = useState(`${profile.name} 副本`)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const submit = async () => {
        if (name.trim() === '') { setError(t('profiles.nameRequired')); return }
        setBusy(true)
        setError('')
        try {
          const result = await callAction('profile.duplicate', { profileId: profile.id, name })
          await onDone(result)
          onClose()
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy(false)
        }
      }
      return h(Modal, {
        title: t('profile.duplicateTitle'),
        subtitle: t('profile.duplicateHint'),
        onClose,
        size: 'narrow',
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, { key: 'ok', variant: 'primary', disabled: busy, onClick: submit }, busy ? h(Spinner) : null, t('profile.duplicateAction')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      h(Field, { label: t('profiles.name'), required: true },
        h('input', {
          className: 'ff-input',
          value: name,
          autoFocus: true,
          onChange: event => setName(event.target.value),
          onKeyDown: event => { if (event.key === 'Enter') submit() },
        })),
      h('div', { className: 'ff-hint' }, fill(t('profile.duplicateFrom'), { name: profile.name })))
    }

    function ProfilesTab({ state, t, reload, notify, openProfileEditor, onCreateTask, uiWorkspace }) {
      const [confirm, setConfirm] = useState(null)
      const [importing, setImporting] = useState(false)
      const [duplicating, setDuplicating] = useState(null)
      const profiles = state.profiles ?? []
      const usage = useMemo(() => {
        const map = new Map()
        for (const task of state.tasks ?? []) {
          map.set(task.profileId, (map.get(task.profileId) ?? 0) + 1)
        }
        return map
      }, [state.tasks])

      const download = (fileName, json) => {
        try {
          const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
          const url = URL.createObjectURL(blob)
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.download = fileName
          document.body.appendChild(anchor)
          anchor.click()
          anchor.remove()
          setTimeout(() => URL.revokeObjectURL(url), 1200)
          notify(t('profile.exported'))
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }

      const exportOne = async (profile) => {
        try {
          const result = await callAction('profile.export', { profileId: profile.id })
          download(result.fileName, result.json)
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }

      const exportAll = async () => {
        try {
          const result = await callAction('profile.exportAll', {})
          if ((result.count ?? 0) === 0) { notify(t('profile.exportEmpty'), 'error'); return }
          download(result.fileName, result.json)
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }

      return h('div', null,
        h(SectionHead, {
          title: t('profiles.title'),
          count: profiles.length,
          actions: h('div', { className: 'ff-row' },
            h(Button, { variant: 'ghost', size: 'sm', icon: 'upload', onClick: () => setImporting(true) }, t('profile.importAction')),
            h(Button, { variant: 'ghost', size: 'sm', icon: 'download', disabled: profiles.length === 0, onClick: exportAll }, t('profile.exportAll')),
            h(Button, { variant: 'primary', icon: 'plus', onClick: () => openProfileEditor(null) }, t('profiles.add'))),
        }),
        h('div', { className: 'ff-hint', style: { marginBottom: 12 } }, t('profiles.subtitle')),
        profiles.length === 0
          ? h(EmptyState, {
            title: t('profiles.empty'),
            body: t('profiles.emptyBody'),
            icon: 'file',
            action: h('div', { className: 'ff-row', style: { justifyContent: 'center' } },
              h(Button, { 'data-tour': 'new-profile', variant: 'primary', icon: 'plus', onClick: () => openProfileEditor(null) }, t('profiles.add')),
              h(Button, { variant: 'soft', icon: 'upload', onClick: () => setImporting(true) }, t('profile.importAction'))),
          })
          : h('div', { className: 'ff-profile-grid' },
            profiles.map(profile => h('div', { key: profile.id, className: 'ff-profile-card' },
              h('div', { className: 'ff-row', style: { justifyContent: 'space-between', alignItems: 'flex-start' } },
                h('div', null,
                  h('div', { className: 'ff-profile-name' }, profile.name),
                  h('div', { className: 'ff-small ff-muted' }, [profile.role, profile.organization].filter(Boolean).join(' · ') || t('app.none'))),
                h(Badge, { tone: 'idle' }, fill(t('profiles.version'), { n: profile.version }))),
              profile.background ? h('div', { className: 'ff-small' }, profile.background) : null,
              profile.responsibilities ? h('div', { className: 'ff-small ff-muted' }, profile.responsibilities) : null,
              profile.style ? h('div', { className: 'ff-small ff-muted' }, `${t('profiles.style')}：${profile.style}`) : null,
              (profile.constraints ?? []).length > 0 ? h('div', { className: 'ff-chip-list' }, profile.constraints.map((item, index) => h('span', { key: index, className: 'ff-chip' }, item))) : null,
              h('div', { className: 'ff-row', style: { marginTop: 2 } },
                h('span', { className: 'ff-small ff-muted' }, fill(t('profiles.usedBy'), { n: usage.get(profile.id) ?? 0 })),
                h('span', { className: 'ff-spacer' }),
                h(Button, { variant: 'ghost', size: 'sm', onClick: () => onCreateTask(profile.id) }, t('profiles.createTask')),
                h(Button, {
                  variant: 'ghost',
                  size: 'sm',
                  icon: 'copy',
                  title: t('profile.duplicateAction'),
                  'aria-label': t('profile.duplicateAction'),
                  onClick: () => setDuplicating(profile),
                }, t('profile.duplicateShort')),
                h(Button, {
                  variant: 'ghost',
                  size: 'sm',
                  icon: 'download',
                  title: t('profile.exportAction'),
                  'aria-label': t('profile.exportAction'),
                  onClick: () => exportOne(profile),
                }, t('profile.exportShort')),
                h(Button, { variant: 'ghost', size: 'sm', icon: 'edit', onClick: () => openProfileEditor(profile) }, t('app.edit')),
                h(Button, {
                  variant: 'ghost',
                  size: 'sm',
                  icon: 'trash',
                  onClick: () => setConfirm({
                    title: t('profiles.delete'),
                    body: t('profiles.deleteConfirm'),
                    danger: true,
                    onConfirm: async () => {
                      try {
                        await callAction('profile.delete', { profileId: profile.id })
                        setConfirm(null)
                        await reload()
                      } catch (failure) {
                        notify(String(failure?.message ?? failure), 'error')
                      }
                    },
                  }),
                }, t('app.delete')))))),
        importing ? h(ProfileImportModal, {
          t,
          uiWorkspace,
          onClose: () => setImporting(false),
          notify,
          onImported: async (result) => {
            const names = (result.imported ?? []).map(item => item.name).join('、')
            notify(fill(t('profile.imported'), { n: result.count ?? 0, names }))
            await reload()
          },
        }) : null,
        duplicating !== null ? h(ProfileDuplicateModal, {
          profile: duplicating,
          t,
          onClose: () => setDuplicating(null),
          onDone: async (result) => {
            notify(fill(t('profile.duplicated'), { name: result.name }))
            await reload()
          },
        }) : null,
        confirm !== null ? h(ConfirmModal, { ...confirm, t, busy: false, onClose: () => setConfirm(null) }) : null)
    }

    // ----------------------------------------------------------------- skills

    function SkillEditorModal({ skill, state, t, onClose, onSaved, notify }) {
      const current = skill.current ?? { version: 1, content: '', changelog: '' }
      const [name, setName] = useState(skill.name)
      const [description, setDescription] = useState(skill.description ?? '')
      const [whenToUse, setWhenToUse] = useState(skill.whenToUse ?? '')
      const [content, setContent] = useState(current.content ?? '')
      const [changelog, setChangelog] = useState('')
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const version = current.version
      const save = async () => {
        setBusy('save')
        setError('')
        try {
          await callAction('skill.update', { skillId: skill.id, name, description, whenToUse, content, changelog })
          notify(t('skills.saved'))
          await onSaved()
          onClose()
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy('')
        }
      }
      const restore = async (target) => {
        setBusy(`restore-${target}`)
        setError('')
        try {
          await callAction('skill.restore', { skillId: skill.id, version: target })
          notify(t('skills.restored'))
          await onSaved()
          onClose()
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy('')
        }
      }
      return h(Modal, {
        title: `${t('skills.editorTitle')} · ${skill.name}`,
        subtitle: `${fill(t('skills.current'), { n: version })} · ${skill.key}`,
        onClose,
        size: 'wide',
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, { key: 'save', variant: 'primary', disabled: busy === 'save', onClick: save }, busy === 'save' ? h(Spinner) : null, t('skills.save')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      h('div', { className: 'ff-note ff-note-success' }, h(Icon, { name: 'check', size: 12 }), ` ${t('skills.registered')}：${skill.key}`),
      h('div', { className: 'ff-grid ff-grid-2' },
        h(Field, { label: t('skills.name') }, h('input', { className: 'ff-input', value: name, onChange: event => setName(event.target.value) })),
        h(Field, { label: t('skills.whenToUse') }, h('input', { className: 'ff-input', value: whenToUse, onChange: event => setWhenToUse(event.target.value) }))),
      h(Field, { label: t('skills.description') }, h('input', { className: 'ff-input', value: description, onChange: event => setDescription(event.target.value) })),
      h(Field, { label: t('skills.content'), hint: t('review.applyHint') }, h('textarea', { className: 'ff-textarea ff-mono', style: { minHeight: 380 }, value: content, onChange: event => setContent(event.target.value) })),
      h(Field, { label: t('skills.changelog') }, h('input', { className: 'ff-input', value: changelog, onChange: event => setChangelog(event.target.value), placeholder: t('skills.changelogPlaceholder') })),
      h('details', { className: 'ff-details' },
        h('summary', null, `${t('skills.history')} · ${(skill.versions ?? []).length}`),
        h('div', { className: 'ff-list', style: { marginTop: 8 } },
          [...(skill.versions ?? [])].reverse().map(item => h('div', { key: item.version, className: 'ff-row', style: { alignItems: 'flex-start' } },
            h('span', { className: 'ff-mono' }, `v${item.version}`),
            h('span', { className: 'ff-small ff-muted', style: { minWidth: 130 } }, formatTime(item.at)),
            h('span', { className: 'ff-small', style: { flex: 1 } }, item.changelog || '—'),
            item.version !== version ? h(Button, { variant: 'ghost', size: 'sm', disabled: busy === `restore-${item.version}`, onClick: () => restore(item.version) }, busy === `restore-${item.version}` ? h(Spinner) : null, t('skills.restore')) : h(Badge, { tone: 'success' }, t('app.current')))))))
    }

    function NewSkillModal({ state, t, onClose, onSaved, notify }) {
      const [name, setName] = useState('')
      const [description, setDescription] = useState('')
      const [whenToUse, setWhenToUse] = useState('')
      const [content, setContent] = useState(t('skills.skeleton'))
      const [categoryId, setCategoryId] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const submit = async () => {
        if (name.trim() === '' || content.trim().length < 50) { setError(t('errors.skillContent')); return }
        setBusy(true)
        setError('')
        try {
          await callAction('skill.create', { name, description, whenToUse, content, categoryId })
          notify(t('skills.skillCreated'))
          await onSaved()
          onClose()
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy(false)
        }
      }
      return h(Modal, {
        title: t('skills.newSkillTitle'),
        onClose,
        size: 'wide',
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, { key: 'save', variant: 'primary', disabled: busy, onClick: submit }, busy ? h(Spinner) : null, t('app.save')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      h('div', { className: 'ff-grid ff-grid-2' },
        h(Field, { label: t('skills.name'), required: true }, h('input', { className: 'ff-input', value: name, onChange: event => setName(event.target.value) })),
        h(Field, { label: t('skills.selectSkill') },
          h('select', { className: 'ff-select', value: categoryId, onChange: event => setCategoryId(event.target.value) },
            h('option', { value: '' }, t('skills.newCategory')),
            (state.categories ?? []).map(category => h('option', { key: category.id, value: category.id }, category.name))))),
      h(Field, { label: t('skills.description') }, h('input', { className: 'ff-input', value: description, onChange: event => setDescription(event.target.value) })),
      h(Field, { label: t('skills.whenToUse') }, h('input', { className: 'ff-input', value: whenToUse, onChange: event => setWhenToUse(event.target.value) })),
      h(Field, { label: t('skills.content') }, h('textarea', { className: 'ff-textarea ff-mono', style: { minHeight: 300 }, value: content, onChange: event => setContent(event.target.value) })))
    }

    function NewCategoryModal({ state, t, onClose, onSaved, notify }) {
      const [name, setName] = useState('')
      const [skillId, setSkillId] = useState((state.skills ?? [])[0]?.id ?? '')
      const [description, setDescription] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const submit = async () => {
        if (name.trim() === '') { setError(t('skills.categoryNameRequired')); return }
        if (skillId === '') { setError(t('skills.selectSkillRequired')); return }
        setBusy(true)
        setError('')
        try {
          await callAction('category.create', { name, skillId, description })
          notify(t('skills.categoryCreated'))
          await onSaved()
          onClose()
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy(false)
        }
      }
      return h(Modal, {
        title: t('skills.newCategoryTitle'),
        onClose,
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('app.cancel')),
          h(Button, { key: 'save', variant: 'primary', disabled: busy, onClick: submit }, busy ? h(Spinner) : null, t('skills.createCategory')),
        ],
      },
      error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
      h(Field, { label: t('skills.categoryName'), required: true }, h('input', { className: 'ff-input', value: name, onChange: event => setName(event.target.value) })),
      h(Field, { label: t('skills.selectSkill') },
        h('select', { className: 'ff-select', value: skillId, onChange: event => setSkillId(event.target.value) },
          (state.skills ?? []).map(skill => h('option', { key: skill.id, value: skill.id }, `${skill.name}（v${skill.current?.version ?? 1}）`)))),
      h(Field, { label: t('skills.description') }, h('input', { className: 'ff-input', value: description, onChange: event => setDescription(event.target.value) })))
    }

    function SkillsTab({ state, t, reload, notify }) {
      const [editing, setEditing] = useState(null)
      const [creatingSkill, setCreatingSkill] = useState(false)
      const [creatingCategory, setCreatingCategory] = useState(false)
      const [confirm, setConfirm] = useState(null)
      const skills = state.skills ?? []
      const categories = state.categories ?? []

      const categoryRows = categories.map(category => {
        const actions = category.builtin
          ? null
          : h(Button, {
            variant: 'ghost',
            size: 'sm',
            icon: 'trash',
            onClick: () => setConfirm({
              title: t('app.delete'),
              body: t('skills.deleteCategoryConfirm'),
              danger: true,
              onConfirm: async () => {
                try {
                  await callAction('category.delete', { categoryId: category.id })
                  setConfirm(null)
                  await reload()
                } catch (failure) {
                  notify(String(failure?.message ?? failure), 'error')
                }
              },
            }),
          }, t('app.delete'))
        return h('tr', { key: category.id },
          h('td', null,
            h('div', { style: { fontWeight: 600 } }, category.name),
            category.description ? h('div', { className: 'ff-small ff-muted' }, category.description) : null,
            category.builtin ? h('span', { className: 'ff-badge ff-badge-idle', style: { marginTop: 3 } }, t('skills.builtin')) : null),
          h('td', null, h('span', { className: 'ff-mono ff-small' }, category.skillName || '—')),
          h('td', null, fill(t('skills.tasks'), { n: category.taskCount })),
          h('td', { style: { textAlign: 'right' } }, actions))
      })

      const categorySection = h('section', null,
        h(SectionHead, {
          title: t('skills.categories'),
          count: categories.length,
          actions: h(Button, { variant: 'soft', icon: 'plus', onClick: () => setCreatingCategory(true) }, t('skills.newCategory')),
        }),
        h('div', { className: 'ff-hint', style: { marginBottom: 10 } }, t('skills.subtitle')),
        h('div', { className: 'ff-card', style: { padding: 0, overflow: 'hidden' } },
          h('table', { className: 'ff-table' },
            h('thead', null,
              h('tr', null,
                h('th', null, t('skills.name')),
                h('th', null, t('skills.selectSkill')),
                h('th', null, t('app.task')),
                h('th', null, ''))),
            h('tbody', null, categoryRows))))

      const skillCards = skills.map(skill => h('div', { key: skill.id, className: 'ff-skill-card' },
        h('div', { className: 'ff-row', style: { justifyContent: 'space-between', alignItems: 'flex-start' } },
          h('div', null,
            h('div', { className: 'ff-profile-name' }, skill.name),
            h('div', { className: 'ff-mono ff-small ff-muted' }, skill.key)),
          h(Badge, { tone: 'brand' }, `v${skill.current?.version ?? 1}`)),
        skill.description ? h('div', { className: 'ff-small' }, skill.description) : null,
        skill.whenToUse ? h('div', { className: 'ff-small ff-muted' }, skill.whenToUse) : null,
        (skill.categoryIds ?? []).length > 0
          ? h('div', { className: 'ff-chip-list' },
            skill.categoryIds.map(id => h('span', { key: id, className: 'ff-chip' }, categories.find(category => category.id === id)?.name ?? id)))
          : null,
        h('div', { className: 'ff-row', style: { marginTop: 2 } },
          h('span', { className: 'ff-small ff-muted' }, formatTime(skill.updatedAt)),
          h('span', { className: 'ff-spacer' }),
          h(Button, { variant: 'ghost', size: 'sm', icon: 'edit', onClick: () => setEditing(skill) }, t('app.edit')))))

      const skillSection = h('section', null,
        h(SectionHead, {
          title: t('skills.skills'),
          count: skills.length,
          actions: h(Button, { variant: 'primary', icon: 'plus', onClick: () => setCreatingSkill(true) }, t('skills.newSkill')),
        }),
        h('div', { className: 'ff-profile-grid' }, skillCards))

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 18 } },
        categorySection,
        skillSection,
        editing !== null ? h(SkillEditorModal, {
          skill: editing,
          state,
          t,
          notify,
          onClose: () => setEditing(null),
          onSaved: reload,
        }) : null,
        creatingSkill ? h(NewSkillModal, { state, t, notify, onClose: () => setCreatingSkill(false), onSaved: reload }) : null,
        creatingCategory ? h(NewCategoryModal, { state, t, notify, onClose: () => setCreatingCategory(false), onSaved: reload }) : null,
        confirm !== null ? h(ConfirmModal, { ...confirm, t, busy: false, onClose: () => setConfirm(null) }) : null)
    }

    // --------------------------------------------------------------- settings

    function SettingsTab({ state, t, reload, notify }) {
      const settings = state.settings ?? {}
      const [formats, setFormats] = useState({ docx: true, pdf: true, doc: true, ...(settings.defaultFormats ?? {}) })
      const [converter, setConverter] = useState(settings.pdfConverter ?? 'auto')
      const [provider, setProvider] = useState(settings.modelRoute?.provider ?? '')
      const [model, setModel] = useState(settings.modelRoute?.model ?? '')
      const [maxTokens, setMaxTokens] = useState(settings.maxOutputTokens ?? 16000)
      const [autoParse, setAutoParse] = useState(settings.autoParse === true)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const save = async () => {
        setBusy(true)
        setError('')
        try {
          await callAction('settings.update', {
            defaultFormats: formats,
            pdfConverter: converter,
            modelRoute: { provider, model },
            maxOutputTokens: Number(maxTokens),
            autoParse,
          })
          notify(t('settings.saved'))
          await reload()
        } catch (failure) {
          setError(String(failure?.message ?? failure))
        } finally {
          setBusy(false)
        }
      }
      const copyPath = async () => {
        try {
          await navigator.clipboard.writeText(state.dataDir ?? '')
          notify(t('app.copied'))
        } catch {
          notify(state.dataDir ?? '', 'info')
        }
      }
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 14 } },
        h(SectionHead, { title: t('settings.title') }),
        error ? h('div', { className: 'ff-note ff-note-error' }, error) : null,
        h('div', { className: 'ff-card' },
          h('div', { className: 'ff-card-title' }, t('settings.data')),
          h('div', { className: 'ff-card-desc' }, t('settings.dataHint')),
          h('div', { className: 'ff-row', style: { marginTop: 8 } },
            h('code', { className: 'ff-mono', style: { flex: 1, wordBreak: 'break-all', background: 'var(--ff-surface-2)', padding: '6px 8px', borderRadius: 6 } }, state.dataDir ?? ''),
            h(Button, { variant: 'soft', size: 'sm', icon: 'copy', onClick: copyPath }, t('app.copy')))),
        h('div', { className: 'ff-card' },
          h('div', { className: 'ff-card-title' }, t('settings.formats')),
          h('div', { className: 'ff-row', style: { marginTop: 8 } },
            ['docx', 'doc', 'pdf'].map(format => h('label', { key: format, className: 'ff-check' },
              h('input', { type: 'checkbox', checked: formats[format] === true, onChange: () => setFormats(previous => ({ ...previous, [format]: !previous[format] })) }),
              t(`gen.${format}`)))),
          h('div', { className: 'ff-card-title', style: { marginTop: 16 } }, t('settings.converter')),
          h('select', { className: 'ff-select', style: { marginTop: 6, maxWidth: 560 }, value: converter, onChange: event => setConverter(event.target.value) },
            h('option', { value: 'auto' }, t('settings.converterAuto')),
            h('option', { value: 'word' }, t('settings.converterWord')),
            h('option', { value: 'soffice' }, t('settings.converterSoffice')),
            h('option', { value: 'off' }, t('settings.converterOff'))),
          h('div', { className: 'ff-row', style: { marginTop: 8 } },
            h(Badge, { tone: state.converters?.microsoftOffice ? 'brand' : 'idle' }, t('settings.officeAvailable')),
            h(Badge, { tone: state.converters?.libreOffice ? 'success' : 'idle' }, state.converters?.libreOffice ? t('settings.sofficeAvailable') : t('settings.sofficeMissing')))),
        h('div', { className: 'ff-card' },
          h('div', { className: 'ff-card-title' }, t('settings.model')),
          h('div', { className: 'ff-card-desc' }, t('settings.modelHint')),
          h('div', { className: 'ff-grid ff-grid-2', style: { marginTop: 8 } },
            h(Field, { label: t('settings.provider') }, h('input', { className: 'ff-input', value: provider, onChange: event => setProvider(event.target.value), placeholder: 'volcengine' })),
            h(Field, { label: t('settings.modelName') }, h('input', { className: 'ff-input', value: model, onChange: event => setModel(event.target.value), placeholder: 'deepseek-v4-1-flash-261017' }))),
          h('div', { className: 'ff-grid ff-grid-2' },
            h(Field, { label: t('settings.maxTokens') }, h('input', { className: 'ff-input', type: 'number', min: 1000, max: 64000, value: maxTokens, onChange: event => setMaxTokens(event.target.value) })),
            h('label', { className: 'ff-check', style: { alignSelf: 'end', paddingBottom: 8 } },
              h('input', { type: 'checkbox', checked: autoParse, onChange: () => setAutoParse(value => !value) }),
              t('settings.autoParse')))),
        h('div', { className: 'ff-card' },
          h('div', { className: 'ff-card-title' }, t('settings.privacy')),
          h('div', { className: 'ff-card-desc' }, t('settings.privacyBody')),
          h('div', { className: 'ff-small ff-muted', style: { marginTop: 6 } }, t('settings.localOnly')),
          h('div', { className: 'ff-note ff-note-warn', style: { marginTop: 8 } },
            h('div', { className: 'ff-row' }, h(Icon, { name: 'warning', size: 13 }), h('strong', null, t('privacy.localModelTitle'))),
            h('div', { style: { marginTop: 4 } }, t('privacy.localModel')),
            h('div', { className: 'ff-small', style: { marginTop: 6 } },
              t('settings.currentRoute') + '：',
              provider.trim() === '' || model.trim() === ''
                ? t('settings.routeDefault')
                : `${provider} / ${model}`))),
        h('div', { className: 'ff-row' },
          h(Button, { variant: 'primary', icon: 'check', disabled: busy, onClick: save }, busy ? h(Spinner) : null, t('settings.save'))))
    }

    function DataFlowModal({ t, onClose, onOpenSettings }) {
      const stays = [t('privacy.stays1'), t('privacy.stays2'), t('privacy.stays3')]
      const leaves = [t('privacy.leaves1'), t('privacy.leaves2'), t('privacy.leaves3')]
      return h(Modal, {
        title: t('privacy.title'),
        onClose,
        size: 'wide',
        footer: [
          h(Button, { key: 'settings', variant: 'soft', icon: 'settings', onClick: onOpenSettings }, t('privacy.openSettings')),
          h(Button, { key: 'ok', variant: 'primary', onClick: onClose }, t('privacy.gotIt')),
        ],
      },
      h('div', { className: 'ff-note' }, t('privacy.intro')),
      h('section', null,
        h('div', { className: 'ff-section-title' }, h(Icon, { name: 'folder', size: 13 }), ' ', t('privacy.stays')),
        h('ul', { className: 'ff-privacy-list' }, stays.map((item, index) => h('li', { key: index }, item)))),
      h('section', null,
        h('div', { className: 'ff-section-title' }, h(Icon, { name: 'warning', size: 13 }), ' ', t('privacy.leaves')),
        h('ul', { className: 'ff-privacy-list' }, leaves.map((item, index) => h('li', { key: index }, item))),
        h('div', { className: 'ff-small ff-muted', style: { marginTop: 6 } }, t('privacy.leavesNote'))),
      h('section', { className: 'ff-note ff-note-warn' },
        h('div', { className: 'ff-row' }, h(Icon, { name: 'sparkles', size: 13 }), h('strong', null, t('privacy.localModelTitle'))),
        h('div', { style: { marginTop: 4 } }, t('privacy.localModel'))))
    }

    /**
     * A render error inside a plugin slot blanks the whole entry, which strands
     * the user on an empty panel. Catch it here and offer a way out.
     */
    class PageBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      componentDidCatch(error, info) {
        try {
          console.error('[file-filling] panel crashed', error, info)
        } catch { /* logging is best effort */ }
      }

      render() {
        if (this.state.error === null) return this.props.children
        const t = this.props.t
        const detail = String(this.state.error?.message ?? this.state.error)
        const title = h('div', { className: 'ff-note ff-note-error' },
          h('div', { className: 'ff-card-title' }, h(Icon, { name: 'warning', size: 14 }), ' ', t('app.crashed')))
        const actions = h('div', { className: 'ff-row', style: { marginTop: 12 } },
          h(Button, { variant: 'primary', icon: 'refresh', onClick: () => this.setState({ error: null }) }, t('app.retry')),
          h(Button, { variant: 'ghost', onClick: () => window.location.reload() }, t('app.reload')))
        const inner = h('div', { className: 'ff-content-inner' },
          title,
          h('div', { className: 'ff-hint' }, t('app.crashedBody')),
          h('pre', { className: 'ff-pre ff-mono', style: { marginTop: 8 } }, detail),
          actions)
        return h('div', { className: 'ff-root' }, h('style', null, CSS), h('div', { className: 'ff-content' }, inner))
      }
    }

    /** Slot entry: the boundary keeps a crash from taking the panel with it. */
    function Panel(props) {
      return h(PageBoundary, { t: props.t }, h(App, props))
    }

    // -------------------------------------------------------------- render pane

    /** Fork picker: every branch that starts at one fork point. */
        /**
     * Fork chooser. Each branch shows what it was filled with — its requirement
     * files, its reference files and the intent in force — so the choice is made
     * on the material set, not just on a version number.
     */
    function BranchMenu({ fork, t, onPick, onClose }) {
      const listBlock = (title, items, emptyText, render) => h('div', { className: 'ff-branch-section' },
        h('div', { className: 'ff-branch-label' }, title, h('span', { className: 'ff-badge ff-badge-idle', style: { marginLeft: 6 } }, items.length)),
        items.length === 0
          ? h('div', { className: 'ff-small ff-muted' }, emptyText)
          : h('div', { className: 'ff-branch-items' }, items.map(render)))

      return h(Modal, {
        title: t('pane.branchTitle'),
        subtitle: t('pane.branchHint'),
        onClose,
        size: 'wide',
        footer: h(Button, { variant: 'soft', onClick: onClose }, t('app.close')),
      },
      h('div', { className: 'ff-list' },
        fork.children.map(child => {
          const materials = child.materials ?? null
          const intent = materials?.intent ?? null
          const intentText = [intent?.text, intent?.principles, intent?.notes].filter(Boolean).join(' ')
          return h('div', {
            key: child.id,
            className: `ff-branch-row${child.active ? ' is-active' : ''}`,
          },
          h('div', { className: 'ff-row' },
            h(Icon, { name: 'branch', size: 14 }),
            h('strong', null, `${t('pane.branch')} · v${child.sequence ?? '?'} · ${child.nodes} ${t('pane.nodes')}`),
            child.active ? h(Badge, { tone: 'brand' }, t('pane.currentBranch')) : null,
            h('span', { className: 'ff-spacer' }),
            h('span', { className: 'ff-small ff-muted ff-mono' }, formatTime(child.at))),
          h('div', { className: 'ff-small ff-muted' }, child.summary || t('app.none')),
          listBlock(t('detail.requirements'), materials?.requirements ?? [], t('branch.noRequirement'), (item, index) =>
            h('span', { key: index, className: 'ff-chip', title: item.summary || item.name }, item.name)),
          listBlock(t('detail.references'), materials?.references ?? [], t('branch.noReference'), (item, index) =>
            h('span', { key: index, className: 'ff-chip', title: item.summary || item.name }, item.name)),
          h('div', { className: 'ff-branch-section' },
            h('div', { className: 'ff-branch-label' }, t('detail.intent')),
            intentText === ''
              ? h('div', { className: 'ff-small ff-muted' }, t('branch.noIntent'))
              : h('div', { className: 'ff-small ff-branch-intent' }, intentText)),
          h('div', { className: 'ff-row', style: { justifyContent: 'flex-end' } },
            h(Button, {
              variant: child.active ? 'soft' : 'primary',
              size: 'sm',
              icon: 'arrowRight',
              onClick: () => onPick(child.leafId),
            }, child.active ? t('branch.viewThis') : t('branch.switchTo'))))
        })))
    }

    /** The single timeline above the preview, with fork points marked. */
        /** "MM-DD HH:mm" — enough to judge whether two versions are minutes or days apart. */
    function formatShortTime(value) {
      if (typeof value !== 'string' || value === '') return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      const pad = (number) => String(number).padStart(2, '0')
      return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    function TimelineStrip({ t, tree, onCheckout, onBranch, busyId }) {
      if (tree === null || tree === undefined) return null
      const byId = new Map((tree.nodes ?? []).map(node => [node.id, node]))
      const forks = new Map((tree.forks ?? []).map(fork => [fork.id, fork]))
      const path = tree.path ?? []
      if (path.length === 0) {
        return h('div', { className: 'ff-timeline is-empty' }, h('span', { className: 'ff-small ff-muted' }, t('pane.noHistory')))
      }
      const tipId = tree.tipId ?? path[path.length - 1]
      const items = []
      for (const id of path) {
        const node = byId.get(id) ?? { id, sequence: '?', summary: '', at: '' }
        const fork = forks.get(id)
        const viewing = id === tree.selectedId
        const isTip = id === tipId
        const time = formatShortTime(node.at)
        const label = `v${node.sequence}${time ? ` · ${time}` : ''}${node.summary ? ` · ${node.summary}` : ''}`
        items.push(h('div', { key: id, className: 'ff-tl-item' },
          items.length === 0 ? null : h('span', { className: 'ff-tl-seg', 'aria-hidden': true }),
          h('button', {
            type: 'button',
            className: `ff-tl-dot${viewing ? ' is-viewing' : ''}${isTip ? ' is-tip' : ''}${busyId === id ? ' is-busy' : ''}`,
            title: `${label}${isTip ? ` · ${t('pane.latest')}` : ''}`,
            'aria-label': label,
            'aria-current': viewing ? 'true' : undefined,
            onClick: () => onCheckout(id),
          },
          h('span', { className: 'ff-tl-seq' },
            `v${node.sequence ?? ''}`,
            isTip ? h('span', { className: 'ff-tl-tip' }, t('pane.latest')) : null),
          h('span', { className: 'ff-tl-time' }, time || t('app.unknown')),
          (node.marksCount ?? 0) > 0 ? h('span', { className: 'ff-tl-mark' }, node.marksCount) : null),
          fork === undefined ? null : h('button', {
            type: 'button',
            className: 'ff-tl-fork',
            title: t('pane.branchHint'),
            'aria-label': t('pane.branchTitle'),
            onClick: () => onBranch(fork),
          }, h(Icon, { name: 'branch', size: 11 }), String(fork.children.length))))
      }
      return h('div', { className: 'ff-timeline', role: 'list', 'data-tour': 'timeline', 'aria-label': t('pane.timeline') }, items)
    }

    /**
     * The right-hand rendering column. It is always present: it renders the
     * template being recognized, or the task's current file (a checked-out
     * historical version included).
     */
    function RenderPane({ t, tab, task, recognition, recognitionId, selectedMarkId, onSelectMark, onAddMark, onCheckout, onSwitchBranch, onRetryConvert, onSelectAttempt, notify }) {
      const [branchFork, setBranchFork] = useState(null)
      const [pdfFile, setPdfFile] = useState(null)
      const [busyId, setBusyId] = useState('')

      useEffect(() => { setBranchFork(null); setPdfFile(null) }, [tab, task?.id, recognitionId])

      const pickBranch = async (forkId, leafId) => {
        setBranchFork(null)
        setBusyId(leafId)
        try {
          if (typeof onSwitchBranch === 'function') await onSwitchBranch(forkId, leafId)
          else await onCheckout(leafId)
        } finally {
          setBusyId('')
        }
      }

      const checkout = async (nodeId) => {
        if (task === null || task === undefined || task.node?.id === nodeId) return
        setBusyId(nodeId)
        try {
          await onCheckout(nodeId)
        } finally {
          setBusyId('')
        }
      }

      let title = t('pane.title')
      let subtitle = t('pane.emptyBody')
      let timeline = null
      let preview = null
      let files = []
      let marks = []
      let version = null
      let readOnly = true
      let extraActions = []

      if (tab === 'tasks' && task !== null && task !== undefined) {
        title = task.name
        subtitle = task.node === null || task.node === undefined
          ? t('pane.noTemplateYet')
          : `v${task.node.sequence} · ${task.node.summary || t('app.none')}`
        timeline = h(TimelineStrip, {
          t,
          tree: task.tree,
          onCheckout: checkout,
          onBranch: fork => setBranchFork(fork),
          busyId,
        })
        if (task.node !== null && task.node !== undefined) {
          preview = task.node.preview
          files = task.node.files
          marks = task.marks ?? []
          version = { id: task.node.id, number: task.node.sequence, mode: task.node.mode }
          readOnly = false
          const missingPdf = (task.formats ?? []).includes('pdf') && !(task.node.files ?? []).some(file => file.format === 'pdf')
          if (missingPdf) {
            extraActions.push(h(Button, {
              key: 'convert',
              variant: 'ghost',
              size: 'sm',
              icon: 'refresh',
              onClick: () => onRetryConvert(task.node.id),
            }, t('gen.retry')))
          }
        }
      } else if (tab === 'recognize' && recognition !== null && recognition !== undefined) {
        // The host returns { ok, recognition, job }; accept either shape.
        const record = recognition.recognition ?? recognition
        title = record.name
        const attempts = record.attempts ?? []
        const selected = attempts.find(attempt => attempt.id === record.selectedAttemptId) ?? attempts[attempts.length - 1] ?? null
        subtitle = selected === null ? t('recognize.noAttempt') : `${selected.summary} · ${formatTime(selected.at)}`
        timeline = attempts.length === 0 ? null : h('div', { className: 'ff-timeline' },
          attempts.map((attempt, index) => h('div', { key: attempt.id, className: 'ff-tl-item' },
            index === 0 ? null : h('span', { className: 'ff-tl-seg', 'aria-hidden': true }),
            h('button', {
              type: 'button',
              className: `ff-tl-dot${attempt.id === record.selectedAttemptId ? ' is-current' : ''}`,
              onClick: () => onSelectAttempt(attempt.id),
              title: attempt.summary,
            }, h('span', { className: 'ff-tl-seq' }, `#${index + 1}`)))))
        if (selected !== null) {
          preview = selected.preview
          files = selected.files
          version = { id: selected.id, number: 1, mode: 'document' }
          readOnly = true
        }
      }

      return h('section', { className: 'ff-pane', 'data-tour': 'pane', 'aria-label': title },
        h('div', { className: 'ff-pane-head' },
          h('div', { style: { minWidth: 0 } },
            h('div', { className: 'ff-pane-title' }, title),
            h('div', { className: 'ff-pane-sub' }, subtitle)),
          h('div', { className: 'ff-row' },
            ...extraActions,
            files.some(file => file.format === 'pdf')
              ? h(Button, { variant: 'ghost', size: 'sm', icon: 'eye', onClick: () => setPdfFile(files.find(file => file.format === 'pdf')) }, t('ver.pdfPreview'))
              : null,
            files.length > 0
              ? h('div', { className: 'ff-file-links' },
                files.map(file => h('a', {
                  key: file.id,
                  className: 'ff-file-link',
                  href: fileUrl(file.id, false),
                  download: file.name,
                  title: file.name,
                }, h(Icon, { name: 'download', size: 12 }), file.format.toUpperCase())))
              : null)),
        timeline,
        h('div', { className: 'ff-pane-body' },
          preview === null || version === null
            ? h(EmptyState, { title: t('pane.empty'), body: t('pane.emptyBody'), icon: 'file' })
            : h(PreviewPane, {
              preview,
              marks,
              files,
              t,
              version,
              onAddMark,
              selectedMarkId,
              onSelectMark,
              notify,
              readOnly,
            })),
        branchFork !== null ? h(BranchMenu, {
          fork: branchFork,
          t,
          onPick: (leafId) => pickBranch(branchFork?.id, leafId),
          onClose: () => setBranchFork(null),
        }) : null,
        pdfFile !== null ? h(PdfPreviewModal, { file: pdfFile, t, onClose: () => setPdfFile(null) }) : null)
    }

    // ------------------------------------------------------------------ recognize

    function RecognizeTab({ state, t, selectedId, onSelect, detail, liveJob, reload, notify, uiWorkspace, onSelectAttempt }) {
      const [picker, setPicker] = useState(false)

      const [busy, setBusy] = useState('')
      const items = state.recognitions ?? []
      const current = detail

      const create = async (path) => {
        setBusy('create')
        try {
          const created = await callAction('recognition.create', { path })
          setPicker(false)
          await onSelect(created.recognitionId)
          notify(t('recognize.created'))
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setBusy('')
        }
      }

      const chooseFile = async () => {
        try {
          const chosen = await pickNativeFile('recognize')
          if (chosen === null) return
          await create(chosen)
        } catch (failure) {
          if (failure?.unavailable === true) { setPicker(true); return }
          notify(String(failure?.message ?? failure), 'error')
        }
      }

      const run = async () => {
        if (current === null) return
        setBusy('run')
        try {
          await callAction('recognition.run', { recognitionId: current.recognition.id })
          notify(t('recognize.started'))
          await reload()
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        } finally {
          setBusy('')
        }
      }

      const remove = async () => {
        if (current === null) return
        try {
          await callAction('recognition.delete', { recognitionId: current.recognition.id })
          await onSelect(null)
          await reload()
        } catch (failure) {
          notify(String(failure?.message ?? failure), 'error')
        }
      }

      const copyPath = async () => {
        const attempt = (current?.recognition.attempts ?? []).find(item => item.id === current?.recognition.selectedAttemptId)
          ?? (current?.recognition.attempts ?? [])[(current?.recognition.attempts ?? []).length - 1]
        const file = attempt?.files?.[0]
        if (file === undefined) return
        try {
          await navigator.clipboard.writeText(file.name)
          notify(t('app.copied'))
        } catch {
          notify(file.name, 'info')
        }
      }

      const running = liveJob?.status === 'running' || (current?.job ?? []).some(job => job.status === 'running')

      return h('div', { className: 'ff-recognize' },
        h('aside', { className: 'ff-recognize-list' },
          h('div', { className: 'ff-row', style: { gap: 6 } },
            h('strong', { style: { flex: 1 } }, t('recognize.title')),
            h(Button, { variant: 'primary', size: 'sm', icon: 'plus', disabled: busy === 'create', onClick: chooseFile }, t('recognize.add'))),
          h('div', { className: 'ff-hint', style: { margin: '6px 0 10px' } }, t('recognize.subtitle')),
          items.length === 0
            ? h('div', { className: 'ff-empty', style: { padding: '16px 12px' } },
              h('strong', null, t('recognize.empty')),
              h('div', { className: 'ff-hint' }, t('recognize.emptyBody')))
            : items.map(item => h('button', {
              key: item.id,
              type: 'button',
              className: `ff-task-item${item.id === selectedId ? ' is-active' : ''}`,
              onClick: () => onSelect(item.id),
            },
            h('span', { className: 'ff-task-name' }, item.name),
            h('span', { className: 'ff-task-meta' },
              h('span', { className: 'ff-badge ff-badge-idle' }, item.sourceKind),
              h('span', null, `${(item.attemptCount ?? 0)} ${t('recognize.attempts')}`),
              item.lastJob?.status === 'running' ? h('span', { className: 'ff-badge ff-badge-warn' }, t('recognize.running')) : null,
              item.lastJob?.status === 'error' ? h('span', { className: 'ff-badge ff-badge-error' }, t('recognize.failed')) : null)))),
        h('div', { className: 'ff-recognize-detail' },
          current === null
            ? h(EmptyState, { title: t('recognize.pick'), body: t('recognize.pickBody'), icon: 'sparkles' })
            : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 12 } },
              h('div', { className: 'ff-card' },
                h('div', { className: 'ff-card-head' },
                  h('div', null,
                    h('h3', { className: 'ff-card-title' }, current.recognition.name),
                    h('div', { className: 'ff-card-desc ff-mono' }, current.recognition.sourcePath)),
                  h('div', { className: 'ff-row' },
                    h(Button, { variant: 'primary', icon: 'sparkles', disabled: running || busy === 'run', onClick: run },
                      running ? h(Spinner, { label: t('recognize.running') }) : null, t('recognize.run')),
                    h(Button, { variant: 'ghost', size: 'sm', icon: 'trash', onClick: remove }, t('app.delete')))),
                h('div', { className: 'ff-hint' }, t('recognize.hint'))),
              liveJob?.status === 'running' || running
                ? h('div', { className: 'ff-note' },
                  h('div', { className: 'ff-row' },
                    h(Spinner),
                    h('strong', null, liveJob?.stage ?? t('recognize.running'))),
                  h('div', { className: 'ff-progress', style: { marginTop: 6 } },
                    h('div', { className: 'ff-progress-bar', style: { width: `${Math.max(5, Math.min(100, Number(liveJob?.progress) || 0))}%` } })))
                : null,
              (current.recognition.attempts ?? []).length === 0
                ? h('div', { className: 'ff-hint' }, t('recognize.noAttempt'))
                : h('div', { className: 'ff-list' },
                  [...current.recognition.attempts].reverse().map(attempt => h('div', {
                    key: attempt.id,
                    className: `ff-version${attempt.id === current.recognition.selectedAttemptId ? ' is-current' : ''}`,
                  },
                  h('div', { className: 'ff-version-head' },
                    h('span', { className: 'ff-version-title' }, formatTime(attempt.at)),
                    h(Badge, { tone: 'idle' }, attempt.engine),
                    attempt.id === current.recognition.selectedAttemptId ? h(Badge, { tone: 'success' }, t('app.current')) : null,
                    h('span', { className: 'ff-spacer' }),
                    h(Button, { variant: 'ghost', size: 'sm', onClick: () => onSelectAttempt(attempt.id) }, t('ver.view'))),
                  h('div', { className: 'ff-version-summary' }, attempt.summary),
                  h('div', { className: 'ff-file-links' },
                    (attempt.files ?? []).map(file => h('a', {
                      key: file.id,
                      className: 'ff-file-link',
                      href: fileUrl(file.id, false),
                      download: file.name,
                    }, h(Icon, { name: 'download', size: 12 }), file.format.toUpperCase())),
                    h('button', { type: 'button', className: 'ff-file-link', onClick: copyPath }, h(Icon, { name: 'copy', size: 12 }), t('recognize.copyName'))),
                  (attempt.warnings ?? []).length > 0
                    ? h('details', { className: 'ff-details', style: { padding: '6px 8px' } },
                      h('summary', null, t('gen.warnings')),
                      h('ul', { className: 'ff-small', style: { margin: 0, paddingLeft: 18 } }, attempt.warnings.map((warning, index) => h('li', { key: index }, warning))))
                    : null))))),
        picker ? h(FilePickerModal, {
          mode: 'recognize',
          t,
          uiWorkspace,
          onClose: () => setPicker(false),
          onConfirm: create,
        }) : null)
    }

    // ------------------------------------------------------------------ entry

    /** Left-rail entry icon; the sidebar supplies size and selection state. */
    function PanelIcon({ size = 20, active = false }) {
      const edge = active ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-label-secondary)'
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
      },
      h('path', { d: 'M6 3.5h8.2L19 8.3V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z', stroke: edge, strokeWidth: 1.5, strokeLinejoin: 'round' }),
      h('path', { d: 'M14 3.5V8.5H19', stroke: edge, strokeWidth: 1.4, strokeLinejoin: 'round' }),
      h('path', { d: 'M8.5 12.2h4.5M8.5 15.2h3.2', stroke: edge, strokeWidth: 1.3, strokeLinecap: 'round', opacity: 0.85 }),
      h('path', { d: 'M12.4 17.7h5.2', stroke: edge, strokeWidth: 1.3, strokeLinecap: 'round', opacity: 0.55 }),
      h('circle', { cx: 8, cy: 18, r: 1.15, fill: edge, opacity: 0.8 }),
      h('path', { d: 'm17.1 15.4 1.3 1.3 2.1-2.4', stroke: edge, strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'file filling: dictionaries')
        const t = ctx.locale.bind(NS)
        translate = t
        // Optional: the host's native directory picker. Without it the picker
        // still works from the home directory and a typed absolute path.
        let uiWorkspace
        try {
          uiWorkspace = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined
        } catch {
          uiWorkspace = undefined
        }
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 40,
          label: () => t('app.title'),
        }, PanelIcon)), 'file filling: sidebar entry')
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          label: () => t('app.title'),
          locale: NS,
          inject: () => ({ t, uiWorkspace }),
        }, Panel)), 'file filling: main panel')
      },
    }
  },
})