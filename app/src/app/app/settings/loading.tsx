import { Bar, Loading, LoadingCard, LoadingFields } from '@/components/ui/loading'

/** Inside the settings page, so its title and menu stay where they are. */
export default function SettingsLoading() {
  return (
    <Loading className="max-w-3xl">
      <LoadingCard>
        <Bar className="w-72" />
        <LoadingFields className="sm:max-w-md" />
      </LoadingCard>
    </Loading>
  )
}
