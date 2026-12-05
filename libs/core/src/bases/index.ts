/**
 * @mycel/core/bases: Dateiformat, Formelsprache und Abfragen der Bases (Bauplan 5, P5).
 *
 * Ein eigener Einstieg statt Teil von `@mycel/core`, damit das Startbundle der App nicht wächst:
 * Importiert wird er nur von Modulen, die erst mit der ersten Base geladen werden. Von anderen
 * sind nur Typ-Importe erlaubt.
 */
export {
  BaseFormatError,
  parseBaseDefinition,
  parsePropertyReference,
  propertyLabel,
  propertyReference,
  type BaseDefinition,
  type BaseFilter,
  type BaseProperty,
  type BasePropertySource,
  type BaseSort,
  type BaseViewDefinition,
} from './base-file';
export { BasesDate, BasesDuration, parseBasesDate, parseBasesDuration } from './dates';
export { ExpressionSyntaxError, parseExpression, type Expression } from './expression-parser';
export { FILE_PROPERTY_NAMES } from './file-values';
export {
  BaseQueryError,
  runBaseQuery,
  type BaseGroup,
  type BaseQueryOptions,
  type BaseResult,
  type BaseRow,
  type BaseSummaryResult,
} from './query';
export { summaryLabel } from './summaries';
export {
  BasesError,
  BasesFile,
  BasesHtml,
  BasesIcon,
  BasesImage,
  BasesLink,
  BasesTag,
  BasesUrl,
  isList,
  isObject,
  resolveLink,
  valueToText,
  type BasesEnvironment,
  type BasesObject,
  type BasesValue,
} from './values';
