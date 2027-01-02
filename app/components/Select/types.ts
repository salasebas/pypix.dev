export interface SelectItem {
  label: string
  value: string
  disabled?: boolean
}

export interface SelectBaseProps {
  items: readonly SelectItem[]
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
}
