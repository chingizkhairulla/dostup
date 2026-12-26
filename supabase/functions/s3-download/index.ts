import { handleTokenizedDownload } from '../_shared/tokenized-download.ts'
import { serveFiles } from '../_shared/serve.ts'
serveFiles(handleTokenizedDownload)
