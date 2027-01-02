import {
  getPublishingGuidePath,
  getPyPIProjectManageUrl,
  getPyPIProjectsUrl,
} from '~/utils/pypi-admin'
import type { IconClass } from '~/types'

interface PypiAdminAction {
  id: string
  label: string
  description: string
  icon: IconClass
  to: string
}

/** Links to PyPI's own admin pages, for one project or for the whole account. */
export function usePypiAdminActions(projectName: MaybeRefOrGetter<string | null> = null) {
  const { t } = useI18n()

  return computed<PypiAdminAction[]>(() => {
    const project = toValue(projectName)
    return [
      project
        ? {
            id: 'manage-project',
            label: t('pypi_admin.actions.manage_project'),
            description: t('pypi_admin.descriptions.manage_project'),
            icon: 'i-lucide:settings',
            to: getPyPIProjectManageUrl(project),
          }
        : {
            id: 'manage-projects',
            label: t('pypi_admin.actions.manage_projects'),
            description: t('pypi_admin.descriptions.manage_projects'),
            icon: 'i-simple-icons:pypi',
            to: getPyPIProjectsUrl(),
          },
      {
        id: 'publishing-guide',
        label: t('pypi_admin.actions.publishing_guide'),
        description: t('pypi_admin.descriptions.publishing_guide'),
        icon: 'i-lucide:book-open',
        to: getPublishingGuidePath(),
      },
    ]
  })
}
