#!/usr/bin/env python3
"""Write the Bilibili submission copy into a .docx next to the video.

Everything a投稿 needs in one file: the title, the description body, tags and the
chapter list, so it can be copied straight into the B站 upload form.
"""
import sys
from docx import Document
from docx.shared import Pt, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn


def set_font(run, size=11, bold=False, color=None, mono=False):
    run.font.size = Pt(size)
    run.font.bold = bold
    name = 'Consolas' if mono else 'Microsoft YaHei'
    run.font.name = name
    run._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    if color is not None:
        run.font.color.rgb = RGBColor(*color)


def heading(doc, text, size=15, color=(0x1F, 0x3B, 0x73), space_before=14):
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.space_before = Pt(space_before)
    paragraph.paragraph_format.space_after = Pt(4)
    set_font(paragraph.add_run(text), size=size, bold=True, color=color)
    return paragraph


def body(doc, text, size=11, bold=False, color=None, indent=0.0, mono=False, space_after=4):
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.space_after = Pt(space_after)
    paragraph.paragraph_format.left_indent = Cm(indent)
    paragraph.paragraph_format.line_spacing = 1.35
    set_font(paragraph.add_run(text), size=size, bold=bold, color=color, mono=mono)
    return paragraph


def bullet(doc, text, size=11):
    paragraph = doc.add_paragraph(style='List Bullet')
    paragraph.paragraph_format.space_after = Pt(2)
    paragraph.paragraph_format.line_spacing = 1.35
    set_font(paragraph.add_run(text), size=size)
    return paragraph


def main():
    target = sys.argv[1] if len(sys.argv) > 1 else 'B站投稿简介.docx'

    doc = Document()
    section = doc.sections[0]
    section.left_margin = Cm(2.4)
    section.right_margin = Cm(2.4)
    section.top_margin = Cm(2.0)
    section.bottom_margin = Cm(2.0)

    # ---- title block
    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(title.add_run('文件填写工作台 · B 站投稿文案'), size=20, bold=True, color=(0x11, 0x1A, 0x2B))

    subtitle = doc.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(subtitle.add_run('DeepSeek Harness 插件 · 宣传片 90 秒 · 1920×1080'), size=10,
             color=(0x5B, 0x63, 0x6F))

    # ---- files
    heading(doc, '一、配套文件', space_before=10)
    bullet(doc, '视频：文件填写工作台-B站宣传片.mp4（1920×1080，30fps，89.7 秒，H.264 + AAC）')
    bullet(doc, '封面：B站封面.png（1920×1080，可直接上传）')
    bullet(doc, '配音：Edge 神经网络语音（zh-CN-YunxiNeural），已做 -15 LUFS 响度归一')
    bullet(doc, '背景音乐：脚本合成（原创），无第三方素材，不涉及音乐版权')

    # ---- titles
    heading(doc, '二、标题（选一个，≤ 80 字）')
    for index, name in enumerate([
        '表格别再重填了｜给 DeepSeek Harness 写了个填写工作台',
        '每月都要重填的表格，我让智能体自己填：原地改写 + 版本分叉',
        '无占位符也能填表？DeepSeek Harness 插件「文件填写工作台」实测',
    ], start=1):
        body(doc, f'{index}. {name}', indent=0.4)

    # ---- description
    heading(doc, '三、简介正文（整段复制）')
    blocks = [
        ('一句话', True),
        ('把每个月都要重填的表格交给智能体：它原地改写你给的那份模板，标题、章节、表头、备注一个都不动。', False),
        ('', False),
        ('它怎么工作', True),
        ('单位下发的表格，能填的往往只有中间那几格空白。插件把这件事拆成一条流水线：', False),
        ('① 档案 —— 先告诉它「谁在填」：角色、单位、写作风格、绝对不能违背的约束。', False),
        ('② 任务 —— 一个任务对应一份要交的文件。', False),
        ('③ 模板 —— 按路径引用你指定的那份表，不导入、不复制、不改动原文件。', False),
        ('④ 材料 —— 填写要求（上级通知、报送口径）＋ 参考信息（上期成稿、本月数据），可以一键解析。', False),
        ('⑤ 意向 —— 用你自己的话写：这次怎么写、什么不能改。', False),
        ('⑥ 生成 —— 原地改写，同时产出 DOCX / DOC / PDF。', False),
        ('', False),
        ('三个最有用的点', True),
        ('· 没有占位符也能填。真实下发件通常一个 {{}} 都没有。插件把每个段落、每个表格单元格的 id 交给模型，只按位置补全：标签后追加、空段落整段替换、空白单元格逐个写入、行数不够补行、章节不够插段——标题、章节、表头、备注与版式一律不动，不会重写整篇文档。', False),
        ('· 一条时间轴，可以分叉。每次生成都是一个版本，全部落盘、永不删除，并标注日期时刻。点旧版本只是「查看」，后面的新版本不会消失；在旧版本上再生成，就在那里分叉，分叉点会列出每条分支当时用的填写要求、参考信息和意向。', False),
        ('· 只有扫描件也能开始。图片、扫描件、纯图像 PDF、乱码文档，先用本地 Windows OCR 读出文字，再由模型还原成可填写的 .docx 模板。图片不上传。', False),
        ('', False),
        ('隐私', True),
        ('档案、技能、时间轴、批改标记只存在本地数据库；插件不收集、不上传任何数据，也不复制你的模板与参考文件。但填写与解析要调用模型 API，调用期间相关内容会发送给 DSH 中配置的模型供应商——想让数据彻底不出本机，请把 DSH 指向本机模型服务。', False),
        ('', False),
        ('安装', True),
        ('DeepSeek Harness（Windows 桌面版）→「插件」→「添加插件」→ 输入 @nashihang777/dsh-file-filling →「安装」。左侧导航栏会出现「文件填写工作台」，首次进入点右上角「新手教程」跟着高亮走一遍。', False),
        ('命令行：plugin_manager install_bundle  target=@nashihang777/dsh-file-filling@0.11.4', False),
        ('', False),
        ('环境要求', True),
        ('Windows 10/11；模板识别依赖 Windows OCR；PDF / DOC 转换需要本机 Microsoft Office 或 LibreOffice（缺失时仍产出 DOCX / XLSX）。', False),
        ('', False),
        ('项目地址', True),
        ('GitHub：https://github.com/nashihang777/dsh-file-filling', False),
        ('npm：https://www.npmjs.com/package/@nashihang777/dsh-file-filling', False),
        ('MIT 许可，欢迎提 issue 和 PR。', False),
        ('', False),
        ('关于本视频', True),
        ('配音为神经网络语音合成，背景音乐由脚本合成（原创），视频与封面均由脚本生成，可再生。', False),
    ]
    for text, is_label in blocks:
        if text == '':
            body(doc, '', space_after=2)
        elif is_label:
            body(doc, text, bold=True, color=(0x2B, 0x55, 0xC8), space_after=2)
        else:
            body(doc, text, space_after=3)

    # ---- tags
    heading(doc, '四、标签（10 个，可直接粘贴）')
    body(doc, 'DeepSeekHarness DSH 插件 AI办公 自动化 Word 效率工具 表格 开源 本地优先', indent=0.4)

    # ---- chapters
    heading(doc, '五、视频分节（投稿时可填「分段章节」）')
    chapters = [
        ('00:00', '每个月都在重填同一份表格'),
        ('00:10', '第一步：先告诉它谁在填'),
        ('00:22', '第二步：指定下发的那份模板'),
        ('00:32', '第三步：要求、参考与意向'),
        ('00:42', '第四步：生成与渲染分栏'),
        ('00:55', '时间轴与分叉'),
        ('01:07', '只有扫描件也能开始'),
        ('01:20', '安装方式'),
    ]
    table = doc.add_table(rows=0, cols=2)
    table.style = 'Light Grid Accent 1'
    for stamp, label in chapters:
        row = table.add_row().cells
        set_font(row[0].paragraphs[0].add_run(stamp), size=10.5, mono=True)
        set_font(row[1].paragraphs[0].add_run(label), size=10.5)

    # ---- checklist
    heading(doc, '六、投稿前检查')
    for item in [
        '封面已上传 B站封面.png，比例 16:9，文字在缩略图尺寸下仍可读。',
        '简介中的 {{}} 与代码片段在 B站会原样显示，不会被解析。',
        '视频音量为 -15 LUFS，B站一般不再自动压缩。',
        '背景音乐为原创合成，无需版权声明；如需更保险，可在简介注明「背景音乐为自制」。',
        '若平台要求转载声明：本项目为 MIT，允许转载，注明来源即可。',
    ]:
        bullet(doc, item, size=10.5)

    doc.save(target)
    print('written:', target)


if __name__ == '__main__':
    main()
