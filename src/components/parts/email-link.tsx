"use client"

// SPDX-FileCopyrightText: 2024-2026 Subrosa.ai
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"

const ENCODED_ADDRESS = "nvfrpslv@fhoebfn.nv"
const MAILTO = btoa(ENCODED_ADDRESS)

function rot13(input: string) {
  return input.replace(/[a-zA-Z]/g, (char) => {
    const base = char <= "Z" ? 65 : 97
    return String.fromCharCode(((char.charCodeAt(0) - base + 13) % 26) + base)
  })
}

function decodeAddress() {
  return rot13(atob(MAILTO))
}

/**
 * The address never changes, so there is nothing to subscribe to — but
 * useSyncExternalStore requires a subscribe function.
 */
const subscribe = () => () => {}

/**
 * Renders a mailto link whose address only ever exists in the DOM after
 * hydration, keeping it out of the static HTML and any pre-render caches.
 *
 * The server snapshot is undefined, so prerendering emits href="#"; the client
 * snapshot decodes the address once hydrated. Read through
 * useSyncExternalStore rather than set from an effect, which would render
 * twice for nothing (react-hooks/set-state-in-effect). The client snapshot is
 * a string, so it compares equal across calls and cannot loop.
 */
export function EmailLink({ children, className, ariaLabel }: {
  children: React.ReactNode
  className?: string
  ariaLabel?: string
}) {
  const href = useSyncExternalStore(
    subscribe,
    () => `mailto:${decodeAddress()}`,
    () => undefined
  )

  return (
    <Button asChild variant="link" className={className}>
      <Link href={href ?? "#"} aria-label={ariaLabel}>
        {children}
      </Link>
    </Button>
  )
}
