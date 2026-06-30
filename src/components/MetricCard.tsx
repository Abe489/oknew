import React from 'react';

interface MetricCardProps {
  title: string;
  value: string | number;
  subValue?: string;
  trend?: 'up' | 'down' | 'neutral';
  icon: React.ReactNode;
}

export function MetricCard({ title, value, subValue, trend, icon }: MetricCardProps) {
  const getTrendColor = () => {
    if (trend === 'up') return 'text-emerald-400 bg-emerald-500/10 border border-emerald-500/20';
    if (trend === 'down') return 'text-rose-400 bg-rose-500/10 border border-rose-500/20';
    return 'text-slate-400 bg-slate-800 border border-slate-700/50';
  };

  const getTextColor = () => {
    if (trend === 'up') return 'text-emerald-400';
    if (trend === 'down') return 'text-rose-400';
    return 'text-slate-100';
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-lg flex flex-col justify-between transition-all hover:border-slate-700 hover:shadow-xl">
      <div className="flex items-center justify-between mb-4">
        <span className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">{title}</span>
        <div className={`p-2 rounded-lg flex items-center justify-center ${getTrendColor()}`}>
          {icon}
        </div>
      </div>
      <div>
        <h3 className={`text-2xl font-bold tracking-tight font-mono ${getTextColor()}`}>
          {value}
        </h3>
        {subValue && (
          <p className="text-[11px] text-slate-400 font-mono mt-1">
            {subValue}
          </p>
        )}
      </div>
    </div>
  );
}
