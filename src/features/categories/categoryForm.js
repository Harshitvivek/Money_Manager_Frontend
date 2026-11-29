import { z } from 'zod'

export const categoryFormSchema = z.object({
  name: z.string().trim().min(1, 'Category name is required.').max(100, 'Category name must be at most 100 characters.'),
  type: z.enum(['INCOME', 'EXPENSE'], { error: 'Select a category type.' }),
})
