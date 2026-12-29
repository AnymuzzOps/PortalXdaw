import { requireAccount } from '../lib/db'
import { licenseStatus, type License } from '../lib/demo'
import type { Member } from './admin'
import { LicenseDesk, type Emission } from './license-desk'
import { QueryError } from './query-error'

export async function LicenseAdmin({ members, licenses, demo, view, search, filter }: {
  members: Member[]; licenses: (License & { instructor_id:string })[]
  demo:boolean; view?:string; search:string; filter:string
}) {
  const documents: Emission[] = []
  if (!demo) {
    const { db } = await requireAccount(true)
    // The old global history was paginated. Read past PostgREST's row cap so
    // renewals stay with their license even when older than the first page.
    const size = 500
    for (let start=0; ; start+=size) {
      const { data, error } = await db.from('issued_documents')
        .select('id,kind,holder,level_name,issued,expires,revoked_at,license_id')
        .order('created_at',{ascending:false}).order('id').range(start,start+size-1)
      if (error) return <QueryError />
      documents.push(...data)
      if (data.length<size) break
    }
  }
  const now = new Date()
  const today = new Intl.DateTimeFormat('sv-SE',{ timeZone:'America/Santiago' }).format(now)
  return <LicenseDesk demo={demo} today={today} documents={documents}
    members={members.map(({ id,name,status,role }) => ({ id,name,status,role }))}
    licenses={licenses.map(l => ({ ...l, status:licenseStatus(l,now) }))}
    initialCertificates={view === 'certificados'} initialSearch={search} initialFilter={filter} />
}
