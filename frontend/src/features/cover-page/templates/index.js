import { assignmentTemplate } from './assignmentTemplate';
import { labReportTemplate } from './labReportTemplate';

export const COVER_TEMPLATES = {
  [assignmentTemplate.id]: assignmentTemplate,
  [labReportTemplate.id]: labReportTemplate,
};

export const COVER_TEMPLATE_LIST = [assignmentTemplate, labReportTemplate];
