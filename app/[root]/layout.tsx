import { Shell } from '../../components/shell'
import { requireAccount } from '../../lib/db'
import { demoProfile } from '../../lib/demo'

export default async function SectionLayout({ children, params }: {
  children: React.ReactNode
  params: Promise<{ root: string }>
}) {
  const { root } = await params
  if (root !== 'portal' && root !== 'demo') return children

  // This layout persists across sections. Each page still checks its own permissions.
  const profile = root === 'demo' ? demoProfile : (await requireAccount()).profile
  return <Shell reservations={'reservations_enabled' in profile && profile.reservations_enabled === true} classes={'can_publish_classes' in profile} base={'/' + root} name={profile.name} admin={root === 'demo' || profile.role === 'admin'}>
    {children}
  </Shell>
}
