// Best-effort ID3v2/MP4/FLAC tag reading for a locally-selected audio
// File, via jsmediatags. Imported from the package's prebuilt browser
// bundle directly (its package.json "browser" field points at a file
// that isn't actually published) rather than the bare specifier.
import jsmediatags from 'jsmediatags/dist/jsmediatags.min.js'

// Resolves { title, artist } — either field may be '' if the file has no
// tag, the format isn't supported, or reading fails outright (untagged
// rips, oddly-encoded files, etc.). Callers should treat this as a first
// guess to pre-fill editable fields with, not a guarantee.
export function readTrackTags(file) {
  return new Promise((resolve) => {
    jsmediatags.read(file, {
      onSuccess: ({ tags }) => {
        resolve({ title: tags.title ?? '', artist: tags.artist ?? '' })
      },
      onError: () => resolve({ title: '', artist: '' }),
    })
  })
}
