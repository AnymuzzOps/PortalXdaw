import { readFile } from 'node:fs/promises'
import path from 'node:path'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb } from 'pdf-lib'

export async function renderDocument(kind: 'certificate' | 'license', name: string, level: string, issued: string, expires: string, starts?: string) {
  const certificate = kind === 'certificate'
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const [image, regular, title] = await Promise.all([
    readFile(path.join(process.cwd(), 'templates', certificate ? 'certificado.jpg' : 'licencia.png')),
    readFile(path.join(process.cwd(), 'public/brand/inter-latin.woff')),
    readFile(path.join(process.cwd(), 'public/brand/Anton-Regular.ttf')),
  ])
  const bg = certificate ? await pdf.embedJpg(image) : await pdf.embedPng(image)
  const body = await pdf.embedFont(regular, { subset:true })
  const display = await pdf.embedFont(title, { subset:true })
  const page = pdf.addPage([612,792])
  page.drawImage(bg,{ x:0,y:0,width:612,height:792 })
  const date = (iso: string) => iso.split('-').reverse().join('/')
  // Baselines measured from the top of each original layout.
  const scale = 612 / (certificate ? 1375 : 2550)
  function field(text: string, left: number, baseline: number, width: number, max: number, heading=false) {
    text = text.normalize('NFC').replace(/\s+/g,' ').trim()
    const font = heading && [...text].every(c => display.getCharacterSet().includes(c.codePointAt(0)!)) ? display : body
    if (!text || ![...text].every(c => font.getCharacterSet().includes(c.codePointAt(0)!))) throw Error('Unsupported text')
    const size = Math.min(max, width / font.widthOfTextAtSize(text,1)) * scale
    const x = (left + width/2)*scale - font.widthOfTextAtSize(text,size)/2
    page.drawText(text,{ font,size,x,y:792-baseline*scale,color:rgb(.06,.04,.04) })
  }
  if (certificate) {
    page.drawRectangle({ x:1177*scale,y:792-213*scale,width:68*scale,height:28*scale,color:rgb(1,1,1) })
    field(issued.slice(0,4),1179,207,63,23)
    field(name,132,552,1110,58,true)
    field(level,132,607,1110,30)
    field(name,264,949,460,23)
    field(name,467,1304,314,22)
    field(date(issued),551,1529,230,25)
    field(date(expires),551,1569,230,25)
  } else {
    field(name.toLocaleUpperCase('es-CL'),170,1264,2210,137,true)
    field(level,390,1472,1770,53)
    field('Fecha de emisión: '+date(issued),375,2551,1800,52)
    const term = starts ? 'Vigencia: '+date(starts)+' al '+date(expires) : 'Vencimiento: '+date(expires)
    field(term,375,2620,1800,52)
  }
  return pdf.save()
}
