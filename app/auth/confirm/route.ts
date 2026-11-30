import { NextRequest, NextResponse } from 'next/server'
import { database } from '../../../lib/db'

export async function GET(request: NextRequest) {
  const db = await database()
  const token = request.nextUrl.searchParams.get('token_hash')
  const type = request.nextUrl.searchParams.get('type')
  const code = request.nextUrl.searchParams.get('code')
  let target = '/acceso?mensaje=El+enlace+no+es+válido+o+ha+vencido.'
  if (db && token && (type === 'email' || type === 'signup' || type === 'recovery')) {
    const { error } = await db.auth.verifyOtp({ token_hash: token, type })
    if (!error) target = type === 'recovery' ? '/restablecer' : '/portal'
  } else if (db && code) {
    const { error } = await db.auth.exchangeCodeForSession(code)
    if (!error) target = '/portal'
  }
  return NextResponse.redirect(new URL(target, process.env.PORTAL_URL || request.url))
}
