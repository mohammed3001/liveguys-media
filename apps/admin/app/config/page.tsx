import { createClient }       from '@/lib/supabase/server'
import { FlagToggle }         from './flag-toggle'
import { ConfigValueEditor }  from './config-value-editor'

interface ConfigEntry {
  key:        string
  value:      unknown
  description: string | null
  category:   string
  is_secret:  boolean
  updated_at: string
}

interface FeatureFlag {
  key:             string
  is_enabled:      boolean
  description:     string | null
  allowed_regions: string[] | null
  rollout_pct:     number
  updated_at:      string
}

const CATEGORY_COLORS: Record<string, string> = {
  payments:      'bg-green-900/40 text-green-400',
  kyc:           'bg-blue-900/40 text-blue-400',
  streaming:     'bg-purple-900/40 text-purple-400',
  moderation:    'bg-red-900/40 text-red-400',
  ads:           'bg-yellow-900/40 text-yellow-400',
  notifications: 'bg-orange-900/40 text-orange-400',
  general:       'bg-gray-700 text-gray-300',
}

function ConfigValue({ value, isSecret }: { value: unknown; isSecret: boolean }) {
  if (isSecret) return <span className="text-gray-600 font-mono text-xs">••••••••</span>
  return <span className="text-indigo-300 font-mono text-xs">{JSON.stringify(value)}</span>
}

export default async function ConfigPage() {
  const supabase = await createClient()

  const [{ data: configs }, { data: flags }] = await Promise.all([
    supabase.from('app_config').select('*').order('category').order('key'),
    supabase.from('feature_flags').select('*').order('key'),
  ])

  const configRows = (configs ?? []) as ConfigEntry[]
  const flagRows   = (flags   ?? []) as FeatureFlag[]

  const grouped = configRows.reduce<Record<string, ConfigEntry[]>>((acc, row) => {
    if (!acc[row.category]) acc[row.category] = []
    acc[row.category].push(row)
    return acc
  }, {})

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-bold text-white">Platform Configuration</h1>
        <p className="text-gray-400 mt-1 text-sm">
          Config values are cached in Redis with a 30-second TTL. Changes propagate automatically.
        </p>
      </div>

      {/* ─── Config Registry ───────────────────────────────────────────── */}
      <section className="space-y-6" aria-labelledby="config-registry-heading">
        <h2 id="config-registry-heading" className="text-lg font-semibold text-white border-b border-gray-800 pb-3">
          Config Registry
        </h2>

        {Object.entries(grouped).map(([category, entries]) => (
          <div key={category} className="glass-card overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-800 flex items-center gap-2">
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${CATEGORY_COLORS[category] ?? CATEGORY_COLORS.general}`}>
                {category}
              </span>
              <span className="text-gray-500 text-xs">{entries.length} settings</span>
            </div>

            <table className="w-full text-sm">
              <thead>
                <tr className="text-gray-500 text-xs uppercase tracking-wider border-b border-gray-800">
                  <th scope="col" className="text-left px-5 py-2">Key</th>
                  <th scope="col" className="text-left px-5 py-2">Value</th>
                  <th scope="col" className="text-left px-5 py-2 hidden md:table-cell">Description</th>
                  <th scope="col" className="text-left px-5 py-2 hidden lg:table-cell">Updated</th>
                  <th scope="col" className="px-5 py-2 w-28"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="/60">
                {entries.map(entry => (
                  <tr key={entry.key} className="group">
                    <td className="px-5 py-3 font-mono text-gray-200 text-xs">{entry.key}</td>
                    <td className="px-5 py-3">
                      <ConfigValue value={entry.value} isSecret={entry.is_secret} />
                    </td>
                    <td className="px-5 py-3 text-gray-500 text-xs hidden md:table-cell">
                      {entry.description ?? '—'}
                    </td>
                    <td className="px-5 py-3 text-gray-600 text-xs hidden lg:table-cell whitespace-nowrap">
                      {new Date(entry.updated_at).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <ConfigValueEditor
                        configKey={entry.key}
                        initialValue={entry.value}
                        isSecret={entry.is_secret}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </section>

      {/* ─── Feature Flags ──────────────────────────────────────────────── */}
      <section className="space-y-4" aria-labelledby="feature-flags-heading">
        <h2 id="feature-flags-heading" className="text-lg font-semibold text-white border-b border-gray-800 pb-3">
          Feature Flags
          <span className="ml-2 text-sm font-normal text-gray-500">
            ({flagRows.filter(f => f.is_enabled).length}/{flagRows.length} enabled)
          </span>
        </h2>

        <div className="glass-card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-gray-500 text-xs uppercase tracking-wider border-b border-gray-800">
                <th scope="col" className="text-left px-5 py-3">Flag</th>
                <th scope="col" className="text-left px-5 py-3 hidden md:table-cell">Description</th>
                <th scope="col" className="text-left px-5 py-3 w-28">Rollout</th>
                <th scope="col" className="text-left px-5 py-3 w-32">Toggle</th>
              </tr>
            </thead>
            <tbody className="/60">
              {flagRows.map(flag => (
                <tr key={flag.key}>
                  <td className="px-5 py-3 font-mono text-gray-200 text-xs">{flag.key}</td>
                  <td className="px-5 py-3 text-gray-500 text-xs hidden md:table-cell">
                    {flag.description ?? '—'}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <div
                        className="flex-1 bg-gray-800 rounded-full h-1.5"
                        role="progressbar"
                        aria-valuenow={flag.rollout_pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${flag.rollout_pct}% rollout`}
                      >
                        <div
                          className="bg-indigo-500 h-1.5 rounded-full"
                          style={{ width: `${flag.rollout_pct}%` }}
                        />
                      </div>
                      <span className="text-gray-500 text-xs w-8 text-right tabular-nums">
                        {flag.rollout_pct}%
                      </span>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <FlagToggle flagKey={flag.key} initialEnabled={flag.is_enabled} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-gray-600 text-xs">
          Toggling a flag writes to the DB and invalidates the Redis cache. No deployment needed.
        </p>
      </section>
    </div>
  )
}
