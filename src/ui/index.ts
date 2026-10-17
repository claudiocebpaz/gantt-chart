/**
 * Design system de Gantt PM (AGENTS §9). Es lo único que /features y /layout usan para la UI.
 * Inventario y API: src/ui/README.md. Especificación visual: docs/ui-ux.md.
 * Ningún tipo, evento ni nombre de SVAR sale de este barrel.
 */
export { AppProviders, ThemeProvider, useThemePreference } from './ThemeProvider';
export type { AppProvidersProps, ResolvedTheme, ThemePreference, ThemeProviderProps } from './ThemeProvider';

export { LocaleTexts } from './LocaleTexts';
export type { LocaleTextGroups, LocaleTextsProps } from './LocaleTexts';

export { APP_NAME, AppLogo, useDocumentTitle } from './brand';
export type { AppLogoProps } from './brand';

export { Icon, ICON_NAMES } from './Icon';
export type { IconName, IconProps } from './Icon';

export { Button } from './Button';
export type { ButtonProps, ButtonVariant, PopupTriggerAttrs } from './Button';
export { IconButton } from './IconButton';
export type { IconButtonProps } from './IconButton';

export { FormField } from './FormField';
export type { FormFieldProps } from './FormField';
export { TextInput } from './TextInput';
export type { TextInputProps } from './TextInput';
export { TextArea } from './TextArea';
export type { TextAreaProps } from './TextArea';
export { NumberInput } from './NumberInput';
export type { NumberInputProps } from './NumberInput';
export { DateInput } from './DateInput';
export type { DateInputProps } from './DateInput';
export { Select } from './Select';
export type { SelectOption, SelectProps } from './Select';
export { UserPicker } from './UserPicker';
export type { MultiUserPickerProps, SingleUserPickerProps, UserPickerOption, UserPickerProps } from './UserPicker';
export { Checkbox } from './Checkbox';
export type { CheckboxProps } from './Checkbox';
export { SegmentedControl } from './SegmentedControl';
export type { SegmentedControlProps, SegmentedOption } from './SegmentedControl';
export { Tabs } from './Tabs';
export type { TabItem, TabsProps } from './Tabs';

export { Modal } from './Modal';
export type { ModalProps } from './Modal';
export { Drawer } from './Drawer';
export type { DrawerProps } from './Drawer';
export { ConfirmAction, useConfirm } from './ConfirmAction';
export type { ConfirmActionProps, ConfirmOptions } from './ConfirmAction';
export { NOTIFY_DURATIONS, useNotify } from './Notify';
export type { Notify, NotifyKind } from './Notify';

export { Avatar, AvatarGroup, avatarColor, describeUsers, PERSON_COLORS } from './Avatar';
export type { AvatarGroupProps, AvatarProps, AvatarSize, AvatarUser } from './Avatar';
export { AVATAR_ACCEPTED_TYPES, AVATAR_MAX_BYTES, AvatarUpload, validateAvatarFile } from './AvatarUpload';
export type { AvatarChange, AvatarUploadProps } from './AvatarUpload';
export { Tag } from './Tag';
export type { TagProps, Tone } from './Tag';
export { Alert } from './Alert';
export type { AlertProps } from './Alert';
export { EmptyState } from './EmptyState';
export type { EmptyStateProps } from './EmptyState';
export { Spinner } from './Spinner';
export type { SpinnerProps } from './Spinner';
export { ProgressBar } from './ProgressBar';
export type { ProgressBarProps } from './ProgressBar';
export { Card } from './Card';
export type { CardProps } from './Card';
export { Page } from './Page';
export type { PageProps } from './Page';
export { PageHeader } from './PageHeader';
export type { PageHeaderProps } from './PageHeader';

export { ContextMenu, Menu } from './Menu';
export type { ContextMenuHandle, ContextMenuProps, MenuEntry, MenuItem, MenuLabel, MenuProps, MenuTriggerProps } from './Menu';
export { Toolbar } from './Toolbar';
export type { ToolbarButton, ToolbarElement, ToolbarItem, ToolbarProps } from './Toolbar';
export { HistoryTimeline, formatDayHeading } from './HistoryTimeline';
export type { HistoryEntry, HistoryTimelineProps } from './HistoryTimeline';

export { formatDateRange, formatShortDate, todayIso } from './formatDates';
