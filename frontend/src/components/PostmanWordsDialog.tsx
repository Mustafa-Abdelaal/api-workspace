import { BookOpen } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { InfoTip } from '@/components/InfoTip'

interface Word {
  /** The word as Postman names it. */
  postman: string
  /** The word as Postboy names it. */
  postboy: string
  /** What differs between the two — on hover or focus only (owner preference 23). */
  differs: string
}

/** The word map from docs/handbook/user-guide/coming-from-postman.md, one sentence per row. */
const WORDS: Word[] = [
  {
    postman: 'Collection',
    postboy: 'Project',
    differs: 'Import a Postman collection and it lands as a project; export a project and it goes back out as a collection.',
  },
  {
    postman: 'Request',
    postboy: 'Endpoint',
    differs: 'A saved request is an Endpoint, kept in the project\'s sidebar. Sending it is still Send.',
  },
  {
    postman: 'Folder',
    postboy: 'Folder',
    differs: 'Works the same, but a folder carries no auth or variables of its own.',
  },
  {
    postman: 'Environment',
    postboy: 'Environment',
    differs: 'One Base URL per project, never per environment: put {{apiHost}} in the Base URL and set it in each environment.',
  },
  {
    postman: 'Collection variables',
    postboy: 'Project variables',
    differs: 'One value per key, shared by every environment; an environment can override it.',
  },
  {
    postman: 'Globals',
    postboy: 'Global variables',
    differs: 'Personal to your account, in every project.',
  },
  {
    postman: 'A variable\'s current value',
    postboy: 'Your own overrides',
    differs: 'A personal value for a shared variable. Add it with Use my own value.',
  },
  {
    postman: 'Examples',
    postboy: 'Examples',
    differs: 'A saved request and response pair; credentials are masked.',
  },
  {
    postman: 'Collection Runner',
    postboy: 'Workflows',
    differs: 'A saved sequence of steps; Threads per step fire the same request many times at once.',
  },
  {
    postman: 'Test scripts (pm.test)',
    postboy: 'Checks',
    differs: 'Rules checked against responses. Nothing you write there is run as a script.',
  },
  {
    postman: 'pm.environment.set',
    postboy: 'Extractions',
    differs: 'A rule pulls a value out of a response into a variable. On import it replaces the script line.',
  },
  {
    postman: 'Pre-request scripts',
    postboy: 'None',
    differs: 'Postboy has no script engine. Use Extractions and Extract rules.',
  },
]

interface PostmanWordsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function PostmanWordsDialog({ open, onOpenChange }: PostmanWordsDialogProps) {
  const headingClass = 'pb-1.5 text-[10px] uppercase tracking-wide text-muted-foreground font-medium'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <BookOpen size={14} className="text-muted-foreground" />
            Coming from Postman
          </DialogTitle>
        </DialogHeader>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border">
              <th className={`text-left ${headingClass}`}>In Postman</th>
              <th className={`text-left ${headingClass}`}>In Postboy</th>
            </tr>
          </thead>
          <tbody>
            {WORDS.map(({ postman, postboy, differs }) => (
              <tr key={postman} className="border-b border-border/40 last:border-0">
                <td className="py-1.5 pr-4 text-foreground">{postman}</td>
                <td className="py-1.5 text-foreground">
                  <div className="flex items-center gap-1">
                    <span>{postboy}</span>
                    <InfoTip label={postboy}>{differs}</InfoTip>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DialogContent>
    </Dialog>
  )
}