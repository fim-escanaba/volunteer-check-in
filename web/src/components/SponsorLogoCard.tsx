import { useRef, useState } from 'react'
import { Check, LoaderCircle, Trash2, Upload } from 'lucide-react'
import { api, sponsorLogoUrl, type SponsorLogo } from '@/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BUILT_IN_LOGO_URL } from '@/lib/badgePdf'
import { fileBaseName, toPrintPng } from '@/lib/image'
import { cn } from '@/lib/utils'

/**
 * Picks the title sponsor logo printed on every badge: the built-in one or an
 * uploaded one. Logos and the choice live on the server, shared by every
 * computer. Only admins (`canManage`) can upload and delete logos.
 */
export function SponsorLogoCard({
  logos,
  canManage,
  onChange,
  onError,
}: {
  logos: SponsorLogo[]
  canManage: boolean
  onChange: (logos: SponsorLogo[]) => void
  onError: (message: string) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const selectedId = logos.find((l) => l.selected)?.id ?? null

  async function run(action: () => Promise<void>) {
    try {
      await action()
    } catch (e) {
      onError((e as Error).message)
    }
  }

  function select(id: number | null) {
    if (id === selectedId) return
    // Shown at once; the server's answer replaces it.
    onChange(logos.map((l) => ({ ...l, selected: l.id === id })))
    void run(async () => onChange(await api.selectSponsorLogo(id)))
  }

  function remove(logo: SponsorLogo) {
    if (!confirm(`Delete the logo “${logo.name}”? Badges already printed aren't affected.`)) return
    void run(async () => {
      await api.deleteSponsorLogo(logo.id)
      onChange(logos.filter((l) => l.id !== logo.id))
    })
  }

  async function upload(file: File) {
    setUploading(true)
    await run(async () => {
      const png = await toPrintPng(file)
      const logo = await api.uploadSponsorLogo(png, fileBaseName(file.name))
      // The new logo is selected on upload.
      onChange([...logos.map((l) => ({ ...l, selected: false })), logo])
    })
    setUploading(false)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Title sponsor logo</CardTitle>
        <CardDescription>Printed on every badge. The choice is shared by all computers.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div role="radiogroup" aria-label="Title sponsor logo" className="flex flex-col gap-1.5">
          <LogoOption
            name="Michigan Tech"
            detail="Built in"
            src={BUILT_IN_LOGO_URL}
            selected={selectedId === null}
            onSelect={() => select(null)}
          />
          {logos.map((logo) => (
            <LogoOption
              key={logo.id}
              name={logo.name}
              detail={`Uploaded by ${logo.uploaded_by}`}
              src={sponsorLogoUrl(logo.id)}
              selected={logo.id === selectedId}
              onSelect={() => select(logo.id)}
              onDelete={canManage ? () => remove(logo) : undefined}
            />
          ))}
        </div>

        {canManage ? (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void upload(file)
              }}
            />
            <Button variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
              {uploading ? <LoaderCircle className="animate-spin" /> : <Upload />}
              Upload logo
            </Button>
            <p className="-mt-1 text-xs text-muted-foreground">
              PNG, JPEG or SVG. A logo on a white or clear background prints best.
            </p>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            New logos are uploaded from the admin account.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function LogoOption({
  name,
  detail,
  src,
  selected,
  onSelect,
  onDelete,
}: {
  name: string
  detail: string
  src: string
  selected: boolean
  onSelect: () => void
  onDelete?: () => void
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-lg border p-1.5 pr-1',
        selected ? 'border-primary bg-primary/5' : 'hover:bg-muted/50',
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
      >
        {/* Logos are made for white paper, so they're shown on white. */}
        <span className="flex h-10 w-20 shrink-0 items-center justify-center rounded-md bg-white p-1">
          <img src={src} alt="" className="max-h-full max-w-full object-contain" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">{detail}</span>
        </span>
        {selected && <Check className="size-4 shrink-0 text-primary" />}
      </button>
      {onDelete && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Delete the logo ${name}`}
          title="Delete"
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      )}
    </div>
  )
}
