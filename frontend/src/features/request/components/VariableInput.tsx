import { useRef, useState, useCallback, useEffect, useId, useLayoutEffect, forwardRef } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { isSecretSuggestion } from '@/lib/secretVariables'
import { playAtCaret, playFocusIgnite, playTypeEnter, typedCharacter } from '@/lib/sakuga/caret'
import { VariableChipSpan } from './variableChips'
import { parseVariableChips } from './variableChipParsing'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

// ── Scope metadata ────────────────────────────────────────────────────────────

const SCOPE_LABELS: Record<VariableSuggestion['scope'], string> = {
  workflow: 'This workflow',
  session: 'Session',
  override: 'Your overrides',
  env: 'Environment',
  project: 'Project',
  global: 'Global',
  builtin: 'Built-in',
}

const SCOPE_ORDER: VariableSuggestion['scope'][] = ['workflow', 'session', 'override', 'env', 'project', 'global', 'builtin']

// ── Autocomplete helpers ──────────────────────────────────────────────────────

/**
 * If the text before `cursorPos` contains an unclosed `{{`, returns the partial
 * key typed after it. Returns null when no active autocomplete context is found.
 */
function findAutocompleteQuery(value: string, cursorPos: number): string | null {
  const before = value.slice(0, cursorPos)
  const openIdx = before.lastIndexOf('{{')
  if (openIdx === -1) return null
  const after = before.slice(openIdx + 2)
  if (after.includes('}}')) return null
  return after
}

/**
 * Replaces the active `{{query` prefix (at `cursorPos`) with `{{selectedKey}}`
 * in `value`. Returns the updated string and new cursor position.
 */
function insertVariable(
  value: string,
  cursorPos: number,
  varKey: string,
): { value: string; cursorPos: number } {
  const before = value.slice(0, cursorPos)
  const openIdx = before.lastIndexOf('{{')
  const prefix = value.slice(0, openIdx)
  const suffix = value.slice(cursorPos)
  const inserted = `{{${varKey}}}`
  return { value: prefix + inserted + suffix, cursorPos: prefix.length + inserted.length }
}

// ── Component ─────────────────────────────────────────────────────────────────

export interface VariableInputProps {
  value: string
  onChange: (value: string) => void
  suggestions: VariableSuggestion[]
  placeholder?: string
  /** Applied to the inner `<input>` element (e.g. `text-transparent` for chip mode). */
  className?: string
  autoFocus?: boolean
  onFocus?: () => void
  onBlur?: () => void
  /** Fires only when the autocomplete dropdown isn't consuming the keystroke (e.g. Enter-to-submit on
   *  a plain row). Enter is also swallowed while the option-less hint popup is open. */
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void
  'aria-label'?: string
  /** Ids of the text that describes the field, such as a note under its row. */
  'aria-describedby'?: string
  /**
   * Opt-in Postman-style display mode: any `{{var}}` token in `value` renders live —
   * while typing, not just once the field blurs — as a distinctly-colored, hoverable
   * span (resolved value preview + session-override input on hover) instead of raw
   * text. Defaults to `false` so existing call sites keep today's plain-text rendering.
   */
  chips?: boolean
  /**
   * Replaces the default "insert `{{key}}` at the caret" behavior when a suggestion is
   * picked — for a field whose `{{` autocomplete means something other than templating
   * (e.g. the Global tab's variable-name field, where picking a shared variable turns
   * the row into a personal override of it).
   */
  onSelectSuggestion?: (suggestion: VariableSuggestion) => void
  /** Set on a request URL field: an unresolved `{{baseUrl}}` chip then explains that a
   *  `/path` already gets the project Base URL. */
  baseUrlHint?: boolean
  /** Shows the typed value as dots (a password field), as a token field does until its Show button is
   *  pressed. The field stays the same element, so switching it never moves the caret or the focus. */
  concealed?: boolean
  /** False where the caller ignores Enter (the URL bar while a request is running), so the Enter effect does not play for nothing. */
  enterEffect?: boolean
}

export const VariableInput = forwardRef<HTMLInputElement, VariableInputProps>(
  function VariableInput(
    { value, onChange, suggestions, placeholder, className, autoFocus, onFocus, onBlur, onKeyDown, 'aria-label': ariaLabel, 'aria-describedby': ariaDescribedBy, chips = false, onSelectSuggestion, baseUrlHint = false, concealed = false, enterEffect = true },
    ref,
  ) {
    const internalRef = useRef<HTMLInputElement>(null)
    const containerRef = useRef<HTMLDivElement>(null)

    // Merge the forwarded ref (object or callback) with the internal ref so that
    // both the parent and this component can access the underlying <input>.
    const setRef = useCallback(
      (el: HTMLInputElement | null) => {
        (internalRef as React.MutableRefObject<HTMLInputElement | null>).current = el
        if (typeof ref === 'function') {
          ref(el)
        } else if (ref) {
          (ref as React.MutableRefObject<HTMLInputElement | null>).current = el
        }
      },
      [ref],
    )
    const inputRef = internalRef

    const [dropdownOpen, setDropdownOpen] = useState(false)
    const [query, setQuery] = useState('')
    const [highlightedIndex, setHighlightedIndex] = useState(0)
    const [dropdownRect, setDropdownRect] = useState<DOMRect | null>(null)
    const [scrollLeft, setScrollLeft] = useState(0)

    // Keep the chip overlay's horizontal position mirrored to the real input's
    // internal scroll so long values stay aligned with the (invisible) caret.
    const syncScroll = useCallback(() => {
      if (inputRef.current) setScrollLeft(inputRef.current.scrollLeft)
    }, [inputRef])

    // ── Filtered + grouped suggestions ─────────────────────────────────────────

    const filtered =
      query.trim() === ''
        ? suggestions
        : suggestions.filter((s) => s.key.toLowerCase().includes(query.toLowerCase()))

    const groups = SCOPE_ORDER.map((scope) => ({
      scope,
      label: SCOPE_LABELS[scope],
      items: filtered.filter((s) => s.scope === scope),
    })).filter((g) => g.items.length > 0)

    const flatItems = groups.flatMap((g) => g.items)

    // The built-ins are always there, so "none of your own yet" can't be read off an empty list.
    const noOwnVariables = suggestions.every((s) => s.scope === 'builtin')
    const showNoneYet = noOwnVariables && (query.trim() === '' || flatItems.length === 0)

    // Combobox wiring (A11Y-06), as in EndpointPicker: the input owns focus and points at
    // the highlighted option with aria-activedescendant, so a screen reader announces it.
    const listboxId = useId()
    const optionId = (index: number) => `${listboxId}-option-${index}`
    const listOpen = dropdownOpen && dropdownRect !== null
    const activeOptionId = listOpen && flatItems[highlightedIndex] ? optionId(highlightedIndex) : undefined

    // Keep the keyboard-highlighted option visible in the scrollable list.
    useEffect(() => {
      if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' })
    }, [activeOptionId])

    // ── Input handlers ──────────────────────────────────────────────────────────

    function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
      const newValue = e.target.value
      onChange(newValue)
      // The typed character floats off the caret, except out of a field that shows dots.
      playAtCaret(e.target, 'type-key', concealed ? undefined : { char: typedCharacter(e.nativeEvent) })
      const cursor = e.target.selectionStart ?? newValue.length
      const q = findAutocompleteQuery(newValue, cursor)
      if (q !== null) {
        setQuery(q)
        setHighlightedIndex(0)
        setDropdownOpen(true)
        if (inputRef.current) setDropdownRect(inputRef.current.getBoundingClientRect())
      } else {
        setDropdownOpen(false)
      }
      syncScroll()
    }

    function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
      // An open popup with no option rows is only a hint ("No variables defined yet…",
      // `No variables match "x"`) — there is nothing to select, so Enter closes it and
      // stops there instead of reaching the field's own Enter action (e.g. Send).
      if (dropdownOpen && flatItems.length === 0 && e.key === 'Enter') {
        e.preventDefault()
        setDropdownOpen(false)
        return
      }

      if (!dropdownOpen || flatItems.length === 0) {
        // An Enter the autocomplete did not take: a plain press, not a held key, a shortcut or an IME's.
        if (enterEffect && e.key === 'Enter' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) {
          playTypeEnter(e.currentTarget)
        }
        onKeyDown?.(e)
        return
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHighlightedIndex((i) => Math.min(i + 1, flatItems.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHighlightedIndex((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter' && flatItems[highlightedIndex]) {
        e.preventDefault()
        selectItem(flatItems[highlightedIndex])
      } else if (e.key === 'Escape') {
        e.preventDefault()
        setDropdownOpen(false)
      }
    }

    const selectItem = useCallback(
      (item: VariableSuggestion) => {
        if (onSelectSuggestion) {
          setDropdownOpen(false)
          onSelectSuggestion(item)
          return
        }
        const input = inputRef.current
        const cursor = input?.selectionStart ?? value.length
        const result = insertVariable(value, cursor, item.key)
        onChange(result.value)
        setDropdownOpen(false)
        requestAnimationFrame(() => {
          if (input) {
            input.focus()
            input.setSelectionRange(result.cursorPos, result.cursorPos)
          }
        })
      },
      [value, onChange, inputRef, onSelectSuggestion],
    )

    // Close dropdown on outside click
    useEffect(() => {
      if (!dropdownOpen) return
      function handlePointerDown(e: PointerEvent) {
        if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
          setDropdownOpen(false)
        }
      }
      document.addEventListener('pointerdown', handlePointerDown)
      return () => document.removeEventListener('pointerdown', handlePointerDown)
    }, [dropdownOpen])

    // ── Autocomplete dropdown portal ────────────────────────────────────────────

    const dropdown =
      listOpen && dropdownRect
        ? createPortal(
            <div
              id={listboxId}
              role="listbox"
              aria-label="Variable suggestions"
              style={{
                position: 'fixed',
                left: dropdownRect.left,
                top: dropdownRect.bottom + 2,
                width: Math.max(dropdownRect.width, 220),
              }}
              className="z-50 bg-popover border border-border rounded-md shadow-lg py-1 max-h-52 overflow-y-auto"
              onPointerDown={(e) => e.preventDefault()}
            >
              {(showNoneYet || flatItems.length === 0) && (
                <div className="px-3 py-2 text-xs text-muted-foreground max-w-[280px]">
                  {showNoneYet
                    ? 'No variables defined yet. Add one in the Variables panel (braces icon in the top bar).'
                    : `No variables match "${query}".`}
                </div>
              )}
              {groups.map((group) => (
                <div key={group.scope} role="group" aria-labelledby={`${listboxId}-${group.scope}`}>
                  <div id={`${listboxId}-${group.scope}`} aria-hidden="true" className="px-2 pt-1 pb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground select-none">
                    {group.label}
                  </div>
                  {group.items.map((item) => {
                    const flatIdx = flatItems.indexOf(item)
                    const isHighlighted = flatIdx === highlightedIndex
                    return (
                      <div
                        key={`${item.scope}:${item.key}`}
                        id={optionId(flatIdx)}
                        role="option"
                        aria-selected={isHighlighted}
                        className={cn(
                          'flex items-baseline gap-2 px-3 py-1 cursor-pointer text-xs select-none',
                          isHighlighted
                            ? 'bg-accent text-accent-foreground'
                            : 'hover:bg-muted/50',
                        )}
                        onPointerDown={(e) => {
                          e.preventDefault()
                          selectItem(item)
                        }}
                        onPointerEnter={() => setHighlightedIndex(flatIdx)}
                      >
                        <span className="font-mono shrink-0">{item.key}</span>
                        {item.value && (
                          <span className="text-muted-foreground truncate text-[10px]">
                            {isSecretSuggestion(item) ? '••••••••' : item.value}
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>,
            document.body,
          )
        : null

    // ── Chip overlay (opt-in `chips` mode) ──────────────────────────────────────
    // The real input's text is made fully transparent (not opacity-0, which would
    // also hide the caret) so it keeps handling typing/selection/autocomplete exactly
    // as before, while a styled overlay renders the same string on top — chip spans
    // for `{{var}}` tokens use zero-footprint styling (color/underline, no padding)
    // so their width matches the plain text exactly and stays pixel-aligned with the
    // native caret live, not just once the field blurs.

    const chipParts = chips ? parseVariableChips(value) : []
    const chipModeActive = chips && chipParts.some((p) => p.type === 'var')

    // The overlay copies the real input's own font size and side padding, read from the
    // rendered field, so a denser field (a Workflow step's `text-[11px]`, a `px-2` auth field)
    // keeps its chips on top of the caret instead of drifting a pixel per character.
    const [overlayBox, setOverlayBox] = useState<{ fontSize: string; paddingLeft: string; paddingRight: string } | null>(null)
    useLayoutEffect(() => {
      const input = inputRef.current
      if (!chipModeActive || !input) return
      const { fontSize, paddingLeft, paddingRight } = getComputedStyle(input)
      if (!fontSize) return
      setOverlayBox((prev) =>
        prev && prev.fontSize === fontSize && prev.paddingLeft === paddingLeft && prev.paddingRight === paddingRight
          ? prev
          : { fontSize, paddingLeft, paddingRight },
      )
    }, [chipModeActive, className, inputRef])

    // ── Render ──────────────────────────────────────────────────────────────────

    return (
      <div ref={containerRef} className="relative w-full">
        <input
          ref={setRef}
          type={concealed ? 'password' : 'text'}
          // Chromium ignores "off" on a password field; "new-password" keeps saved logins out.
          autoComplete={concealed ? 'new-password' : undefined}
          dir="auto"
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={listOpen}
          aria-controls={listOpen ? listboxId : undefined}
          aria-activedescendant={activeOptionId}
          spellCheck={false}
          className={cn(
            'flex h-7 w-full min-w-0 rounded-lg border border-input bg-input/30 px-3 py-1 font-mono text-xs text-foreground shadow-xs placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring',
            className,
            // Must win over any text-color class in `className` — the chip overlay only
            // reads correctly when the real input's own text stays fully hidden.
            chipModeActive ? 'text-transparent caret-foreground' : undefined,
          )}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={(e) => {
            playFocusIgnite(e.currentTarget)
            onFocus?.()
          }}
          onBlur={() => {
            // Picking an option never blurs (its pointerdown is preventDefault'd), so a
            // real blur means focus moved on (Tab, click elsewhere) — don't leave the
            // dropdown floating over whatever took focus.
            setDropdownOpen(false)
            onBlur?.()
          }}
          onScroll={syncScroll}
          onClick={syncScroll}
          onKeyUp={syncScroll}
        />
        {chipModeActive && (
          <div
            className={cn('absolute inset-0 flex items-center pointer-events-none overflow-hidden rounded-lg', !overlayBox && 'px-3')}
            style={overlayBox ?? undefined}
            aria-hidden
          >
            <span
              className="flex items-center overflow-hidden whitespace-nowrap"
              style={{ transform: `translateX(-${scrollLeft}px)` }}
            >
              {chipParts.map((part, i) =>
                part.type === 'text' ? (
                  <span key={i} className={cn('font-mono text-foreground whitespace-pre', !overlayBox && 'text-xs')}>
                    {part.content}
                  </span>
                ) : (
                  <VariableChipSpan key={i} varKey={part.key} suggestions={suggestions} inheritFontSize={!!overlayBox} baseUrlHint={baseUrlHint} />
                ),
              )}
            </span>
          </div>
        )}
        {dropdown}
      </div>
    )
  },
)
