import React from 'react';
import { HelpTooltip } from './HelpTooltip';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  suffix?: string;
  helpText?: string;
  tooltip?: string;
  indicator?: 'safe' | 'moderate' | 'risky';
}

export const Input: React.FC<InputProps> = ({ label, suffix, helpText, tooltip, indicator, className = '', value, ...props }) => {
  const generated = React.useId();
  const id = props.id ?? generated;
  const empty = typeof value === 'number' && !Number.isFinite(value);
  const indicatorColors = {
    safe: 'border-green-500 ring-green-500',
    moderate: 'border-yellow-500 ring-yellow-500',
    risky: 'border-red-500 ring-red-500',
  };

  const borderClass = indicator ? indicatorColors[indicator] : 'border-gray-300 dark:border-gray-600';

  return (
    <div className={`min-w-0 flex flex-col gap-1 ${className}`}>
      <div className="flex items-center text-sm font-medium text-gray-700 dark:text-gray-300">
        <label htmlFor={id}>{label}</label>
        {tooltip && <HelpTooltip label={label} content={tooltip} />}
      </div>
      <div className="relative">
        <input
          id={id}
          value={empty ? '' : value}
          aria-invalid={empty}
          className={`w-full min-w-0 rounded-md border bg-white pl-2 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 dark:bg-gray-800 dark:text-white ${suffix ? 'pr-12' : 'pr-2'} ${borderClass} ${indicator ? 'focus:border-transparent' : 'focus:border-blue-500 focus:ring-blue-500'}`}
          {...props}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-500">
            {suffix}
          </span>
        )}
      </div>
      {helpText && (
        <p className="text-xs text-gray-500 dark:text-gray-400">{helpText}</p>
      )}
    </div>
  );
};
