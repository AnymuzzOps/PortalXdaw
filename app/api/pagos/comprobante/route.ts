import { readFile } from 'node:fs/promises'
import path from 'node:path'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument } from 'pdf-lib'
import { requireAccount } from '../../../../lib/db'
import { gateways, type Gateway } from '../../../../lib/payments'

export async function GET(req:Request) {
  const {db} = await requireAccount()
  // La misma consulta con RLS que el historial. Nunca se usa la clave de servicio.
  const {data} = await db.from('payments').select('id,reference,concept,amount,paid_at,transaction_id,provider,profiles(name,username)')
    .eq('id',new URL(req.url).searchParams.get('id') || '').eq('status','paid').maybeSingle()
  if (!data) return new Response(null,{status:404})
  const person = Array.isArray(data.profiles)?data.profiles[0]:data.profiles
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(await readFile(path.join(process.cwd(),'public/brand/inter-latin.woff')),{subset:true})
  const page = doc.addPage([612,450])
  const lines = [
    'XDAW · Comprobante de prueba',
    'Sandbox · Sin valor tributario ni cargo real',
    'Instructor: '+person.name+' · '+person.username,
    'Concepto: '+data.concept,
    'Referencia: '+data.reference,
    'Total: CLP '+Number(data.amount).toLocaleString('es-CL'),
    'Pasarela: '+gateways[data.provider as Gateway],
    'Operación: '+data.transaction_id,
    'Confirmación: '+new Date(data.paid_at).toLocaleString('es-CL',{timeZone:'America/Santiago'})+' (Chile)',
    'Cobro: '+data.id,
  ]
  lines.forEach((line,i)=>{
    const text = line.replace(/[\x00-\x1f]/g,' ')
    const size = Math.min(i===0?24:13,524/font.widthOfTextAtSize(text,1))
    page.drawText(text,{x:44,y:392-i*36,font,size})
  })
  return new Response(new Uint8Array(await doc.save()),{headers:{
    'Content-Type':'application/pdf','Cache-Control':'private, no-store',
    'Content-Disposition':'attachment; filename="xdaw-sandbox-'+data.id+'.pdf"'
  }})
}
