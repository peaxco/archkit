import { commonErrors } from '@{{name}}/contracts/common/errors/commonErrors.ts'

import { defineErrors } from './defineErrors.ts'

export const commonError = defineErrors(commonErrors)
