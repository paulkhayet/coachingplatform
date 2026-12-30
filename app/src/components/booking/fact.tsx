import { MapPin, Phone, Video } from 'lucide-react'

/** The ways to meet, as guests see them before they book. `sends` is what they get once they have. */
export const PLACES = {
  video_link: { icon: Video, label: 'Video call', sends: 'details' },
  phone: { icon: Phone, label: 'Phone call', sends: null },
  in_person: { icon: MapPin, label: 'In person', sends: 'address' },
  zoom: { icon: Video, label: 'Zoom call', sends: 'link' },
  google_meet: { icon: Video, label: 'Google Meet', sends: 'link' },
}

/** One thing to know about what someone is booking or buying, beside its picture. */
export function Fact({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return <span className="flex items-start gap-2.5"><Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> <span className="min-w-0">{children}</span></span>
}
