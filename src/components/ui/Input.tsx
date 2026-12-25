import React from 'react';
import { HelpTooltip } from './HelpTooltip';
import { useFieldIssue } from './fieldIssue';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  labelAction?: React.ReactNode;
  suffix?: string;
  helpText?: string;
  tooltip?: string;
  indicator?: 'safe' | 'moderate' | 'risky';
}

interface FieldProps {
  id?: string;
  label: string;
  labelAction?: React.ReactNode;
  tooltip?: string;
  className?: string;
  children: React.ReactNode;
  note?: React.ReactNode;
}

export function Field({ id, label, labelAction, tooltip, className = '', children, note }: FieldProps) {
  return <div className={`form-field ${className}`}>
    <div className="field-label flex items-start [overflow-wrap:anywhere]">
      {id ? <label htmlFor={id}>{label}</label> : <span>{label}</span>}
      {tooltip && <HelpTooltip label={label} content={tooltip} />}
      {labelAction}
    </div>
    {children}
    {note && <div className="space-y-1">{note}</div>}
  </div>;
}

export const Input: React.FC<InputProps> = ({ label, labelAction, suffix, helpText, tooltip, indicator, className = '', value, ...props }) => {
  const generated = React.useId();
  const id = props.id ?? generated;
  const issue = useFieldIssue(id);
  const empty = typeof value === 'number' && !Number.isFinite(value);
  const describedBy = [props['aria-describedby'], issue && `${id}-error`, !issue && suffix && `${id}-unit`, helpText && `${id}-help`].filter(Boolean).join(' ');
  const indicatorColors = {
    safe: 'border-positive',
    moderate: 'border-caution',
    risky: 'border-danger',
  };

  const borderClass = props.readOnly ? 'bg-accent-soft text-accent' : issue || empty ? 'field-invalid' : indicator ? indicatorColors[indicator] : '';

  return (
    <Field id={id} label={label} labelAction={labelAction} tooltip={tooltip} className={className} note={(issue || helpText) && <>
      {issue && <p id={`${id}-error`} role="alert" className="text-xs leading-4 text-danger [overflow-wrap:anywhere]">{issue}</p>}
      {helpText && <p id={`${id}-help`} className="text-xs text-muted">{helpText}</p>}
    </>}>
      <div className={`field-control flex min-w-0 items-center ${borderClass}`}>
        <input
          {...props}
          id={id}
          value={empty ? '' : value}
          aria-invalid={issue || empty ? true : props['aria-invalid'] ?? false}
          aria-describedby={describedBy || undefined}
          className={`min-w-0 flex-1 rounded-md bg-transparent py-1.5 pl-2.5 text-sm tabular-nums focus:outline-none ${suffix ? 'pr-1' : 'pr-2.5'}`}
        />
        {suffix && (
          <span id={`${id}-unit`} className="pointer-events-none shrink-0 pr-2 text-xs text-muted">
            {suffix}
          </span>
        )}
      </div>
    </Field>
  );
};
