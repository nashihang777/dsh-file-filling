/**
 * Scene script and artwork for the Bilibili promo video.
 *
 * One entry per shot: the spoken line (also burned in as a subtitle, because most
 * people watch muted), the headline, and an HTML fragment that mimics the real
 * workbench. The mockups reuse the plugin's palette and layout so the video looks
 * like the product rather than like a generic tech ad.
 */

export const PALETTE = {
  brand: '#3b6ef5',
  brandLight: '#6e96ff',
  teal: '#2ee6b0',
  warn: '#f0b452',
  ink: '#eef2fb',
  muted: '#93a1bd',
  cardInk: '#1b1f27',
  cardMuted: '#5b636f',
  line: '#dfe3ea',
  lineStrong: '#c6ccd6',
  surface: '#f7f8fa',
  surface2: '#eef0f4',
}

const DOC = `
<div class="doc">
  <div class="doc-title">部门工作月报</div>
  <div class="doc-meta">填报单位：<b>示例单位综合处</b>　　填报人：<b>张三</b>　　报送日期：<b>2026-11-29</b></div>
  <div class="doc-h">一、本月工作总体情况</div>
  <div class="doc-p">本月共完成各类事项 128 项，其中新增 46 项，办结 79 项，在办 3 项；完成合同额 <b>960.2</b> 万元，累计 <b>10892.1</b> 万元，占年度计划的 <b>87.8%</b>。</div>
  <div class="doc-h">二、主要工作进展</div>
  <table class="doc-table">
    <tr><th>序号</th><th>重点工作</th><th>本月进展</th><th>完成情况</th></tr>
    <tr><td>1</td><td>设备安装调试</td><td>完成设备安装与单机调试</td><td class="ok">已完成</td></tr>
    <tr><td>2</td><td>专项检查整改</td><td>配合上级专项检查，12 项问题全部闭环</td><td class="ok">已完成</td></tr>
    <tr><td>3</td><td>业务培训</td><td>组织 2 期业务培训，覆盖 46 人次</td><td class="ok">已完成</td></tr>
  </table>
  <div class="doc-h">三、存在问题</div>
  <div class="doc-p">部分项目进度滞后，主要原因是外部审批环节用时超出预期（平均 23 天，计划 15 天）。</div>
  <div class="doc-h">四、下一步工作计划</div>
  <div class="doc-p">1. 加强重点项目调度，按周跟踪关键节点。　2. 推进未到位岗位的人员招聘与交接。</div>
  <div class="doc-note">备注：金额单位万元，保留一位小数；本单位将按此格式汇总上报。</div>
</div>`

/** A blank office form: the thing everyone actually receives. */
const BLANK_FORM = `
<div class="doc doc--dim">
  <div class="doc-title">部门工作月报</div>
  <div class="doc-meta">填报单位：<span class="blank"></span>　　填报人：<span class="blank"></span></div>
  <div class="doc-h">一、本月工作总体情况</div>
  <div class="blank-line"></div>
  <div class="blank-line" style="width:88%"></div>
  <div class="doc-h">二、主要工作进展</div>
  <table class="doc-table doc-table--blank">
    <tr><th>序号</th><th>重点工作</th><th>本月进展</th><th>完成情况</th></tr>
    <tr><td class="cell-blank"></td><td class="cell-blank"></td><td class="cell-blank"></td><td class="cell-blank"></td></tr>
    <tr><td class="cell-blank"></td><td class="cell-blank"></td><td class="cell-blank"></td><td class="cell-blank"></td></tr>
  </table>
  <div class="doc-h">三、存在问题</div>
  <div class="blank-line"></div>
  <div class="doc-h">四、下一步工作计划</div>
  <div class="blank-line" style="width:70%"></div>
  <div class="doc-note">备注：金额单位万元，保留一位小数；本单位将按此格式汇总上报。</div>
</div>`

export const SCENES = [
  {
    id: 'hook',
    brandmark: true,
    headline: '每个月，重填一遍',
    kicker: '痛点',
    narration: '每个月底，都要把同一份表格重新填一遍：标题不能动，表头不能动，能填的只有中间那几格空白。',
    aside: `<div class="aside">
      <div class="aside-num">12<span>次 / 年</span></div>
      <div class="aside-txt">同一份表格，一年填十二遍<br>每次都<b>从零开始</b></div>
    </div>`,
    art: `
      <div class="shot shot--hook">
        ${BLANK_FORM}
        <div class="hook-tag"><span class="hook-dot"></span>需要填写的部分，只占很小一块</div>
      </div>`,
  },
  {
    id: 'profile',
    headline: '先告诉它：谁在填',
    kicker: '第一步 · 档案 Profile',
    narration: '文件填写工作台会先问你一件事：谁在填。角色、单位、写作风格，还有绝对不能违背的约束，都写进档案。',
    art: `
      <div class="shot">
        <div class="card card--form">
          <div class="card-head"><span class="card-dot"></span><b>新建档案</b><span class="card-sub">只存在本地</span></div>
          <div class="form-grid">
            <div class="field"><label>名称</label><div class="input">张三 · 综合处</div></div>
            <div class="field"><label>角色</label><div class="input">综合处副主任</div></div>
            <div class="field field--wide"><label>背景</label><div class="input input--area">本人姓名张三，在综合处工作 8 年，长期负责月度、季度统计报表与工作总结。</div></div>
            <div class="field field--wide"><label>写作风格</label><div class="input input--area">简洁、正式、少用形容词；数据先行，结论在后；不使用第一人称。</div></div>
            <div class="field field--wide"><label>约束</label>
              <div class="chips">
                <span class="chip chip--warn">不得编造数据</span>
                <span class="chip chip--warn">金额单位为万元</span>
                <span class="chip chip--warn">不写计划当已完成</span>
              </div>
            </div>
          </div>
        </div>
      </div>`,
  },
  {
    id: 'template',
    headline: '指定下发的那份模板',
    kicker: '第二步 · 模板',
    narration: '然后指定单位下发的那份模板。它不导入、不复制你的文件，只记住路径；没有占位符，也照样能填。',
    art: `
      <div class="shot shot--two">
        <div class="card card--list">
          <div class="card-head"><span class="card-dot"></span><b>填写任务</b></div>
          <div class="task-item is-active"><b>2026 年 11 月部门工作月报</b><span>日常统计类填表 · v3</span></div>
          <div class="task-item"><b>项目任务书</b><span>任务书写作 · 待填写</span></div>
          <div class="file-row">
            <svg class="ico" viewBox="0 0 24 24"><path d="M6 3.5h8.2L19 8.3V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M14 3.5V8.5H19"/></svg>
            <div class="file-meta"><b>部门工作月报（下发版）.docx</b><span>按路径引用 · 不复制 · 不改动</span></div>
            <span class="badge badge--teal">已读取</span>
          </div>
          <div class="hintline">检测到占位符：<b>0 个</b> —— 仍然可以填写</div>
        </div>
        <div class="scan-side">
          <div class="fill-panel">
            <div class="fill-title">按位置精确填写，不重写整篇</div>
            <div class="fill-row"><span class="fill-dot"></span><b>填报单位：</b><i>标签后追加</i></div>
            <div class="fill-row"><span class="fill-dot"></span><b>填报人：</b><i>标签后追加</i></div>
            <div class="fill-row"><span class="fill-dot"></span><b>空段落 × 3</b><i>整段替换</i></div>
            <div class="fill-row"><span class="fill-dot"></span><b>表格 3 行</b><i>逐格写入</i></div>
            <div class="fill-foot">标题、章节、表头、备注一律不动</div>
          </div>
        </div>
      </div>`,
  },
  {
    id: 'materials',
    headline: '要求、参考、与意向',
    kicker: '第三步 · 材料与意向',
    narration: '再把上级通知、上期成稿和本月数据放进去，写下这次的意向：按上期语气，不要新增章节。',
    art: `
      <div class="shot">
        <div class="card card--form">
          <div class="mat-row">
            <span class="badge badge--brand">填写要求</span>
            <b>填写要求-11月月报.txt</b>
            <span class="badge badge--teal">已解析 · 8 条明确要求</span>
          </div>
          <div class="mat-row">
            <span class="badge badge--brand">参考信息</span>
            <b>参考数据-11月.xlsx</b>
            <span class="badge badge--teal">已解析 · 12 项可用数据</span>
          </div>
          <div class="mat-row">
            <span class="badge badge--brand">参考信息</span>
            <b>参考-上期月报.docx</b>
            <span class="badge badge--teal">已解析 · 语气与结构</span>
          </div>
          <div class="intent">
            <div class="intent-label">意向与原则</div>
            <div class="intent-text">按上期月报的语气写，不要新增章节，重点写专项检查整改；数据只取参考表里的数。</div>
          </div>
        </div>
      </div>`,
  },
  {
    id: 'generate',
    headline: '原地改写，不另存',
    kicker: '第四步 · 渲染分栏',
    narration: '点生成。它在原地改写那份模板，标题、章节、表头、备注一个都没动；右边的渲染栏随时能看，不用下载。',
    art: `
      <div class="shot shot--split">
        <div class="pane">
          <div class="pane-head">
            <div><b>2026 年 11 月部门工作月报</b><span>v3 · 按模板位置填写</span></div>
            <div class="pane-acts"><span class="badge">DOCX</span><span class="badge">PDF</span></div>
          </div>
          <div class="pane-tl">
            <span class="tl-node">v1<small>模板</small></span>
            <span class="tl-seg"></span>
            <span class="tl-node">v2<small>10-30</small></span>
            <span class="tl-seg"></span>
            <span class="tl-node tl-node--now">v3<small>最新</small></span>
          </div>
          <div class="pane-body">${DOC}</div>
        </div>
      </div>`,
  },
  {
    id: 'timeline',
    headline: '一条时间轴，可分叉',
    kicker: '版本与分叉',
    narration: '每次生成都是一个版本，排在同一条时间轴上。点旧版本只是回看，后面的不会消失；在旧版本上再生成，就在这里分叉。',
    art: `
      <div class="shot shot--stack">
        <div class="card card--tl">
          <div class="tl-row">
            <span class="tl-node">v1<small>原始模板</small></span>
            <span class="tl-seg"></span>
            <span class="tl-node">v2<small>10-30 14:02</small></span>
            <span class="tl-seg"></span>
            <span class="tl-node tl-node--now">v3<small>最新</small></span>
          </div>
          <div class="tl-hint">点旧版本只是查看，<b>后面的版本不会消失</b></div>
        </div>
        <div class="fork-note">
          <span class="fork-pill">在 v2 上再生成 → 分叉点</span>
          <span>两条分支各自的填写要求、参考信息与意向，都记在版本里</span>
        </div>
        <div class="branch-cards">
          <div class="branch-card">
            <div class="branch-head"><b>分支 A · v3</b><span class="badge badge--teal">当前</span></div>
            <div class="branch-line"><span>填写要求</span> 填写要求-11月月报.txt</div>
            <div class="branch-line"><span>参考信息</span> 参考数据-11月.xlsx</div>
            <div class="branch-line"><span>意向</span> 按 A 口径写，数据用参考数据</div>
          </div>
          <div class="branch-card branch-card--alt">
            <div class="branch-head"><b>分支 B · v4</b><span class="badge">另一条</span></div>
            <div class="branch-line"><span>填写要求</span> 精简口径说明.md</div>
            <div class="branch-line"><span>参考信息</span> 无</div>
            <div class="branch-line"><span>意向</span> 按 B 口径写，简洁一点</div>
          </div>
        </div>
      </div>`,
  },
  {
    id: 'recognize',
    headline: '只有扫描件也能开始',
    kicker: '模板识别',
    narration: '手里只有扫描件？本地 OCR 先读出文字，智能体再把它还原成可填写的模板。识别在你自己的电脑上完成，图片不会上传。',
    art: `
      <div class="shot shot--flow">
        <div class="flow-box">
          <div class="paper-scan">
            <div class="scan-title">部门周报</div>
            <div class="scan-line w60"></div>
            <div class="scan-line w80"></div>
            <div class="scan-line w70"></div>
            <div class="scan-line w85"></div>
            <div class="scan-line w50"></div>
          </div>
          <div class="flow-label">扫描件 · 照片</div>
        </div>
        <div class="flow-arrow"><span>本地 OCR</span><i></i></div>
        <div class="flow-box">
          <div class="mini-doc mini-doc--built">
            <div class="mini-title">部门周报</div>
            <div class="mini-field">部门：<span class="ph">{{部门}}</span></div>
            <div class="mini-field">周次：<span class="ph">{{周次}}</span></div>
            <div class="mini-field">本周完成：<span class="ph">{{本周完成工作}}</span></div>
            <div class="mini-field">存在问题：<span class="ph">{{存在问题}}</span></div>
            <div class="mini-field">下周计划：<span class="ph">{{下周计划}}</span></div>
          </div>
          <div class="flow-label flow-label--ok">可填写的 .docx 模板</div>
        </div>
      </div>`,
  },
  {
    id: 'install',
    brandmark: true,
    headline: '搜一下就能装',
    kicker: '安装',
    narration: '在 DeepSeek Harness 的插件里搜索这个名字，点安装就能用。表格，不该占据你的月底。',
    art: `
      <div class="shot shot--cta">
        <div class="cta-steps">
          <div class="cta-step"><span class="num">1</span>打开 DeepSeek Harness，进入「插件」</div>
          <div class="cta-step"><span class="num">2</span>点「添加插件」，输入下面的名字</div>
          <div class="cta-step"><span class="num">3</span>点「安装」，左侧导航栏出现「文件填写工作台」</div>
        </div>
        <div class="cmd">@nashihang777/dsh-file-filling</div>
        <div class="cta-foot">
          <span>npm</span><span>MIT</span><span>本地优先</span><span>支持无占位符模板</span>
        </div>
      </div>`,
  },
]

/** Shared stylesheet for every scene: presentation frame + workbench mockups. */
export const SCENE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1920px; height: 1080px; }
  body {
    font-family: "Microsoft YaHei", "Segoe UI", system-ui, sans-serif;
    color: ${PALETTE.ink};
    background:
      radial-gradient(1200px 700px at 86% 4%, rgba(59,110,245,.28), transparent 62%),
      radial-gradient(900px 560px at 4% 98%, rgba(46,230,176,.12), transparent 66%),
      linear-gradient(158deg, #0b101c 0%, #070a12 56%, #090c15 100%);
    position: relative; overflow: hidden;
  }
  body::before {
    content: ""; position: absolute; inset: 0;
    background-image:
      linear-gradient(rgba(255,255,255,.04) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,.04) 1px, transparent 1px);
    background-size: 64px 64px;
    mask-image: radial-gradient(1100px 760px at 26% 34%, #000 18%, transparent 76%);
  }
  .topline { position: absolute; left: 0; right: 0; top: 0; height: 4px;
    background: linear-gradient(90deg, ${PALETTE.brand} 0%, ${PALETTE.teal} 48%, rgba(46,230,176,0) 88%); }

  /* ---- text block ---- */
  .head { position: absolute; left: 96px; top: 112px; width: 560px; z-index: 4; }
  .kicker {
    display: inline-flex; align-items: center; gap: 10px;
    font-size: 20px; font-weight: 700; letter-spacing: .18em;
    color: ${PALETTE.brandLight}; border: 1px solid rgba(143,176,255,.40);
    background: rgba(59,110,245,.12); padding: 10px 20px; border-radius: 999px;
  }
  .kicker::before { content: ""; width: 8px; height: 8px; border-radius: 50%;
    background: ${PALETTE.teal}; box-shadow: 0 0 14px ${PALETTE.teal}; }
  h1 { margin-top: 30px; font-size: 60px; line-height: 1.26; font-weight: 800; letter-spacing: -.01em; }
  h1 .accent { background: linear-gradient(96deg, #9dbcff 0%, ${PALETTE.brandLight} 52%, ${PALETTE.teal} 100%);
    -webkit-background-clip: text; background-clip: text; color: transparent; }
  .head .rule { margin-top: 28px; width: 108px; height: 5px; border-radius: 5px;
    background: linear-gradient(90deg, ${PALETTE.brand}, ${PALETTE.teal}); }

  /* ---- subtitle ---- */
  .sub {
    position: absolute; left: 96px; right: 96px; bottom: 74px; z-index: 5;
    font-size: 34px; line-height: 1.5; font-weight: 600; color: #f4f7ff;
    text-align: center; text-shadow: 0 3px 22px rgba(0,0,0,.85);
  }
  .sub em { font-style: normal; color: ${PALETTE.teal}; }
  .prog { position: absolute; left: 0; bottom: 0; height: 5px; background: linear-gradient(90deg, ${PALETTE.brand}, ${PALETTE.teal}); }
  .brandmark { position: absolute; right: 96px; top: 46px; z-index: 4; text-align: right;
    font-size: 20px; color: ${PALETTE.muted}; letter-spacing: .04em; }
  .brandmark b { display: block; font-size: 24px; color: #dce6ff; letter-spacing: .01em; margin-bottom: 6px; }

  /* ---- shot containers ---- */
  .shot { position: absolute; z-index: 3; }
  .shot--hook { left: 800px; top: 150px; width: 880px; }
  .shot:not(.shot--hook):not(.shot--two):not(.shot--split):not(.shot--stack):not(.shot--flow):not(.shot--cta) {
    left: 760px; top: 150px; width: 1060px;
  }
  .shot--two { left: 760px; top: 150px; width: 1060px; display: flex; gap: 26px; }
  .shot--split { left: 700px; top: 120px; width: 1160px; }
  .shot--stack { left: 700px; top: 150px; width: 1160px; }
  .shot--flow { left: 700px; top: 220px; width: 1160px; display: flex; align-items: center; justify-content: center; gap: 34px; }
  .shot--cta { left: 700px; top: 170px; width: 1160px; }

  /* ---- card kit ---- */
  .card { background: #fff; color: ${PALETTE.cardInk}; border-radius: 18px; padding: 26px 30px;
    box-shadow: 0 34px 90px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.06); }
  .card-head { display: flex; align-items: center; gap: 12px; margin-bottom: 22px; font-size: 21px; }
  .card-dot { width: 10px; height: 10px; border-radius: 50%; background: ${PALETTE.brand}; }
  .card-sub { margin-left: auto; font-size: 16px; color: ${PALETTE.cardMuted}; }

  .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .field { display: flex; flex-direction: column; gap: 7px; }
  .field--wide { grid-column: 1 / -1; }
  .field label { font-size: 16px; color: ${PALETTE.cardMuted}; font-weight: 600; }
  .input { background: #fff; border: 1px solid ${PALETTE.lineStrong}; border-radius: 10px;
    padding: 12px 14px; font-size: 19px; color: #1b1f27; }
  .input--area { line-height: 1.55; font-size: 17px; color: #2b3240; }
  .chips { display: flex; flex-wrap: wrap; gap: 10px; }
  .chip { font-size: 17px; padding: 7px 14px; border-radius: 999px; background: ${PALETTE.surface2};
    border: 1px solid ${PALETTE.lineStrong}; color: #2b3240; }
  .chip--warn { background: rgba(240,180,82,.16); border-color: rgba(200,129,26,.45); color: #8a5a12; }

  .badge { display: inline-flex; align-items: center; font-size: 15px; padding: 4px 11px;
    border-radius: 999px; background: ${PALETTE.surface2}; color: ${PALETTE.cardMuted};
    border: 1px solid ${PALETTE.line}; white-space: nowrap; }
  .badge--brand { background: rgba(59,110,245,.12); color: #2b55c8; border-color: rgba(59,110,245,.35); font-weight: 600; }
  .badge--teal { background: rgba(24,180,130,.14); color: #0d7a5a; border-color: rgba(24,180,130,.35); font-weight: 600; }
  .badge--warn { background: rgba(240,180,82,.18); color: #8a5a12; border-color: rgba(200,129,26,.40); font-weight: 600; }

  /* ---- 1. blank form ---- */
  .doc { background: #fff; color: #1b1f27; border-radius: 14px; padding: 34px 40px;
    box-shadow: 0 34px 90px rgba(0,0,0,.55); font-family: "宋体", SimSun, serif; }
  .doc--dim { position: relative; }
  .doc-title { font-family: "黑体", SimHei, sans-serif; font-size: 34px; font-weight: 700; text-align: center; margin-bottom: 20px; }
  .doc-meta { font-size: 17px; color: #40474f; margin-bottom: 20px; }
  .doc-h { font-family: "黑体", SimHei, sans-serif; font-size: 21px; font-weight: 700; margin: 20px 0 10px; }
  .doc-p { font-size: 17px; line-height: 1.75; color: #2b3240; }
  .doc-note { margin-top: 18px; font-size: 15px; color: #6b7280; }
  .doc-table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 16px; }
  .doc-table th, .doc-table td { border: 1px solid #c9cfd8; padding: 9px 10px; text-align: left; }
  .doc-table th { background: #eef0f4; font-weight: 700; text-align: center; }
  .doc-table .ok { color: #0d7a5a; font-weight: 700; }
  .blank { display: inline-block; width: 150px; border-bottom: 1.5px solid #b9c0cb; }
  .blank-line { height: 13px; border-radius: 4px; margin: 10px 0; width: 96%;
    background: repeating-linear-gradient(90deg, rgba(240,180,82,.30) 0 10px, transparent 10px 18px);
    border-bottom: 1px dashed rgba(200,129,26,.55); }
  .doc-table--blank .cell-blank { background: rgba(240,180,82,.22); border: 1px dashed rgba(200,129,26,.55); height: 34px; }
  .aside { margin-top: 40px; display: flex; align-items: flex-end; gap: 20px; }
  .aside-num { font-size: 92px; font-weight: 800; line-height: 1;
    background: linear-gradient(180deg, #fff, #9dbcff); -webkit-background-clip: text;
    background-clip: text; color: transparent; }
  .aside-num span { font-size: 26px; font-weight: 600; margin-left: 8px;
    color: #93a1bd; -webkit-text-fill-color: #93a1bd; }
  .aside-txt { font-size: 20px; line-height: 1.7; color: #b8c6e2; padding-bottom: 6px; }
  .aside-txt b { color: #f5c877; }
  .hook-tag { margin-top: 18px; display: inline-flex; align-items: center; gap: 10px;
    font-size: 19px; color: #f5c877; background: rgba(240,180,82,.12);
    border: 1px solid rgba(240,180,82,.40); padding: 10px 18px; border-radius: 10px; }
  .hook-dot { width: 9px; height: 9px; border-radius: 2px; background: #f0b452; }

  /* ---- 3. task list ---- */
  .card--list { width: 470px; }
  .task-item { border: 1px solid ${PALETTE.line}; border-radius: 12px; padding: 14px 16px;
    display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; font-size: 18px; }
  .task-item b { font-size: 19px; }
  .task-item span { font-size: 15px; color: ${PALETTE.cardMuted}; }
  .task-item.is-active { border-color: ${PALETTE.brand}; background: rgba(59,110,245,.07); }
  .file-row { display: flex; align-items: center; gap: 12px; border: 1px solid ${PALETTE.line};
    border-radius: 12px; padding: 14px 16px; margin-top: 6px; }
  .ico { width: 30px; height: 30px; fill: none; stroke: ${PALETTE.brand}; stroke-width: 1.7;
    stroke-linecap: round; stroke-linejoin: round; flex: 0 0 auto; }
  .file-meta { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .file-meta b { font-size: 18px; }
  .file-meta span { font-size: 14px; color: ${PALETTE.cardMuted}; }
  .file-row .badge { margin-left: auto; }
  .hintline { margin-top: 14px; font-size: 16px; color: ${PALETTE.cardMuted}; }
  .hintline b { color: #8a5a12; }

  .scan-side { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 14px; }
  .mini-doc { background: #fff; border-radius: 14px; padding: 26px 30px; width: 100%;
    box-shadow: 0 24px 60px rgba(0,0,0,.5); display: flex; flex-direction: column; gap: 12px; }
  .mini-line { height: 11px; border-radius: 4px; background: #e6eaf1; }
  .mini-line.w90 { width: 90%; } .mini-line.w80 { width: 80%; }
  .mini-line.w70 { width: 70%; } .mini-line.w50 { width: 50%; }
  .mini-blanks { display: flex; gap: 10px; }
  .mini-blanks span { flex: 1; height: 26px; border-radius: 5px; background: rgba(240,180,82,.22);
    border: 1px dashed rgba(200,129,26,.55); }
  .mini-caption { font-size: 17px; color: ${PALETTE.muted}; }
  .fill-panel { background: #fff; color: ${PALETTE.cardInk}; border-radius: 16px; padding: 26px 28px;
    box-shadow: 0 30px 76px rgba(0,0,0,.55); width: 100%; }
  .fill-title { font-size: 21px; font-weight: 700; margin-bottom: 18px; color: #0d7a5a; }
  .fill-row { display: flex; align-items: center; gap: 12px; padding: 11px 0;
    border-bottom: 1px solid ${PALETTE.line}; font-size: 18px; }
  .fill-row b { font-weight: 600; }
  .fill-row i { margin-left: auto; font-style: normal; font-size: 15px; color: ${PALETTE.cardMuted};
    background: ${PALETTE.surface2}; border: 1px solid ${PALETTE.line}; border-radius: 999px; padding: 3px 11px; }
  .fill-dot { width: 9px; height: 9px; border-radius: 2px; background: ${PALETTE.teal}; flex: 0 0 auto; }
  .fill-foot { margin-top: 16px; font-size: 16px; color: ${PALETTE.cardMuted}; }

  /* ---- 4. materials ---- */
  .mat-row { display: flex; align-items: center; gap: 14px; padding: 15px 0;
    border-bottom: 1px solid ${PALETTE.line}; font-size: 19px; }
  .mat-row b { font-weight: 600; }
  .mat-row .badge:last-child { margin-left: auto; }
  .intent { margin-top: 20px; background: rgba(59,110,245,.06); border: 1px solid rgba(59,110,245,.30);
    border-radius: 12px; padding: 18px 20px; }
  .intent-label { font-size: 16px; font-weight: 700; color: #2b55c8; margin-bottom: 8px; }
  .intent-text { font-size: 20px; line-height: 1.6; color: #1b1f27; }

  /* ---- 5. render pane ---- */
  .pane { background: #fff; color: ${PALETTE.cardInk}; border-radius: 16px; overflow: hidden;
    box-shadow: 0 34px 90px rgba(0,0,0,.6); display: flex; flex-direction: column; }
  .pane-head { display: flex; align-items: center; justify-content: space-between; padding: 18px 24px;
    border-bottom: 1px solid ${PALETTE.line}; }
  .pane-head b { font-size: 20px; display: block; }
  .pane-head span { font-size: 15px; color: ${PALETTE.cardMuted}; }
  .pane-acts { display: flex; gap: 8px; }
  .pane-tl { display: flex; align-items: center; gap: 10px; padding: 14px 24px;
    border-bottom: 1px solid ${PALETTE.line}; background: ${PALETTE.surface}; }
  .pane-body { padding: 26px 34px 30px; max-height: 620px; overflow: hidden;
    mask-image: linear-gradient(180deg, #000 78%, transparent 100%); }
  .pane-body .doc { box-shadow: none; border-radius: 0; padding: 0; }

  .tl-node { display: inline-flex; flex-direction: column; align-items: center; gap: 2px;
    min-width: 108px; padding: 8px 14px; border-radius: 11px; border: 1px solid ${PALETTE.lineStrong};
    background: #fff; font-size: 19px; font-weight: 700; color: #2b55c8; }
  .tl-node small { font-size: 13px; font-weight: 500; color: ${PALETTE.cardMuted}; }
  .tl-node--now { background: ${PALETTE.teal}; border-color: ${PALETTE.teal}; color: #06221a;
    box-shadow: 0 0 26px rgba(46,230,176,.55); }
  .tl-node--now small { color: rgba(6,34,26,.7); }
  .tl-seg { width: 46px; height: 3px; border-radius: 3px; background: linear-gradient(90deg, #b9c6e6, #7f9be0); }

  /* ---- 6. timeline + fork ---- */
  .card--tl { padding: 26px 30px; }
  .tl-row { display: flex; align-items: center; gap: 14px; position: relative; }
  .fork-note { display: flex; align-items: center; gap: 16px; margin: 20px 0 4px;
    font-size: 18px; color: ${PALETTE.muted}; }
  .fork-pill { font-size: 18px; font-weight: 700; color: #f5c877; background: rgba(240,180,82,.14);
    border: 1px solid rgba(240,180,82,.45); padding: 8px 16px; border-radius: 999px; white-space: nowrap; }
  .tl-hint { margin-top: 22px; font-size: 18px; color: ${PALETTE.cardMuted}; }
  .tl-hint b { color: #0d7a5a; }
  .branch-cards { display: flex; gap: 22px; margin-top: 22px; }
  .branch-card { flex: 1; background: #fff; color: ${PALETTE.cardInk}; border-radius: 14px;
    border: 2px solid ${PALETTE.teal}; padding: 20px 22px; box-shadow: 0 24px 60px rgba(0,0,0,.5); }
  .branch-card--alt { border-color: ${PALETTE.lineStrong}; opacity: .92; }
  .branch-head { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; font-size: 20px; }
  .branch-head .badge { margin-left: auto; }
  .branch-line { font-size: 16px; color: #2b3240; line-height: 1.6; margin-top: 6px; }
  .branch-line span { display: inline-block; min-width: 92px; color: ${PALETTE.cardMuted}; font-weight: 600; }

  /* ---- 7. recognition flow ---- */
  .flow-box { display: flex; flex-direction: column; align-items: center; gap: 16px; }
  .paper-scan { width: 380px; height: 460px; background: linear-gradient(160deg,#f2f4f8,#dfe4ec);
    border-radius: 10px; padding: 34px 30px; box-shadow: 0 28px 70px rgba(0,0,0,.55);
    border: 1px solid rgba(255,255,255,.5); transform: rotate(-1.6deg); }
  .scan-title { font-family: "黑体", SimHei, sans-serif; font-size: 26px; font-weight: 700;
    color: #2b3240; text-align: center; margin-bottom: 26px; }
  .scan-line { height: 12px; border-radius: 3px; background: rgba(60,70,90,.22); margin-bottom: 16px; }
  .scan-line.w60 { width: 60%; } .scan-line.w70 { width: 70%; }
  .scan-line.w80 { width: 80%; } .scan-line.w85 { width: 85%; } .scan-line.w50 { width: 50%; }
  .flow-label { font-size: 19px; color: ${PALETTE.muted}; }
  .flow-label--ok { color: ${PALETTE.teal}; font-weight: 600; }
  .flow-arrow { display: flex; flex-direction: column; align-items: center; gap: 10px; }
  .flow-arrow span { font-size: 18px; font-weight: 700; color: ${PALETTE.teal}; letter-spacing: .06em; }
  .flow-arrow i { display: block; width: 120px; height: 3px; border-radius: 3px;
    background: linear-gradient(90deg, rgba(46,230,176,.2), ${PALETTE.teal}); position: relative; }
  .flow-arrow i::after { content: ""; position: absolute; right: -2px; top: -6px;
    border-left: 14px solid ${PALETTE.teal}; border-top: 8px solid transparent; border-bottom: 8px solid transparent; }
  .mini-doc--built { width: 430px; }
  .mini-title { font-family: "黑体", SimHei, sans-serif; font-size: 24px; font-weight: 700;
    text-align: center; color: #1b1f27; margin-bottom: 18px; }
  .mini-field { font-size: 18px; color: #2b3240; margin-bottom: 12px; }
  .ph { font-size: 17px; color: #0d7a5a; background: rgba(24,180,130,.14);
    border: 1px solid rgba(24,180,130,.35); border-radius: 6px; padding: 2px 8px; }

  /* ---- 8. install ---- */
  .cta-steps { display: flex; flex-direction: column; gap: 20px; }
  .cta-step { display: flex; align-items: center; gap: 18px; font-size: 27px; color: #e8eefc; }
  .cta-step .num { width: 44px; height: 44px; border-radius: 50%; background: rgba(59,110,245,.22);
    border: 1px solid rgba(143,176,255,.5); color: #cfe0ff; display: grid; place-items: center;
    font-size: 22px; font-weight: 700; flex: 0 0 auto; }
  .cmd { margin-top: 34px; font-family: "Cascadia Code", Consolas, monospace; font-size: 40px;
    color: #06221a; background: ${PALETTE.teal}; padding: 22px 30px; border-radius: 14px;
    display: inline-block; box-shadow: 0 0 44px rgba(46,230,176,.4); }
  .cta-foot { margin-top: 30px; display: flex; gap: 14px; }
  .cta-foot span { font-size: 19px; color: ${PALETTE.muted}; border: 1px solid rgba(255,255,255,.16);
    background: rgba(255,255,255,.05); padding: 8px 16px; border-radius: 8px; }
`
