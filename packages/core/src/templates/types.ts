export type StarterTemplateCategory =
  | 'dashboard'
  | 'mobile'
  | 'marketing'
  | 'design-system'
  | 'wireframe'
  | 'slides'

export interface StarterTemplate {
  id: string
  name: string
  category: StarterTemplateCategory
  width: number
  height: number
  description: string
  jsx: string
}
