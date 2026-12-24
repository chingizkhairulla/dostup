import { handlePresignedUpload } from '../_shared/presigned-upload.ts'
import { serve } from '../_shared/serve.ts'
serve(handlePresignedUpload)
