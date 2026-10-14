// STUB (commit de tests en rojo). La implementación llega en el commit siguiente.
import type { DateOnly, Task, TaskType } from './types';

export interface Calendar {
  addDays(date: DateOnly, days: number): DateOnly;
  diffDays(end: DateOnly, start: DateOnly): number;
  snapStart(date: DateOnly): DateOnly;
  nextStart(predecessorEnd: DateOnly): DateOnly;
  endFor(start: DateOnly, duration: number): DateOnly;
}

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

const todo = (): never => {
  throw new Error('no implementado');
};

export const calendarDays: Calendar = {
  addDays: todo,
  diffDays: todo,
  snapStart: todo,
  nextStart: todo,
  endFor: todo,
};

export function parseDateOnly(_value: string): DateParts | null {
  return todo();
}
export function formatDateOnly(_parts: DateParts): DateOnly {
  return todo();
}
export function isDateOnly(_value: unknown): _value is DateOnly {
  return todo();
}
export function compareDates(_a: DateOnly, _b: DateOnly): -1 | 0 | 1 {
  return todo();
}
export function maxDate(_a: DateOnly, _b: DateOnly): DateOnly {
  return todo();
}
export function minDate(_a: DateOnly, _b: DateOnly): DateOnly {
  return todo();
}
export function addCalendarDays(_date: DateOnly, _days: number): DateOnly {
  return todo();
}
export function diffCalendarDays(_end: DateOnly, _start: DateOnly): number {
  return todo();
}
export function dayOfWeek(_date: DateOnly): number {
  return todo();
}
export function toDisplayEnd(_task: Pick<Task, 'start' | 'end' | 'type'>): DateOnly {
  return todo();
}
export function fromDisplayEnd(_start: DateOnly, _displayEnd: DateOnly, _type: TaskType): DateOnly {
  return todo();
}
export function durationOf(_task: Pick<Task, 'start' | 'end'>, _calendar: Calendar): number {
  return todo();
}
