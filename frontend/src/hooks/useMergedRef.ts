import * as React from "react"

function setRef<T>(ref: React.Ref<T> | undefined, node: T) {
  if (!ref) return
  if (typeof ref === "function") {
    ref(node)
  } else {
    (ref as React.RefObject<T | null>).current = node
  }
}

// Composes two refs into one stable callback ref so an internal ref (e.g. a
// primitive claiming `inputRef` to suppress a hidden native input) and a
// caller-supplied external ref both receive the same DOM node, instead of
// the second one silently overwriting the first via prop-spread ordering.
// Exposed as a Hook (not a plain function) so the refs are only read inside
// the returned callback ref's body — never during render itself, which is
// what `react-hooks/refs` flags when a plain function receives raw refs as
// call arguments in JSX prop position.
export function useMergedRef<T>(refA: React.Ref<T> | undefined, refB: React.Ref<T> | undefined): React.RefCallback<T> {
  return React.useCallback(
    (node: T) => {
      setRef(refA, node)
      setRef(refB, node)
    },
    [refA, refB],
  )
}
