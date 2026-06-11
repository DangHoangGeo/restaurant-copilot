"use client";
import React from 'react';
import { Smile } from 'lucide-react';

interface IconProps extends React.SVGAttributes<SVGElement> {
  name: React.ComponentType<React.SVGAttributes<SVGElement> & { size?: number }>;
  size?: number;
  className?: string;
}

export const Icon = ({ name: IconComponent, size = 20, className = "", ...props }: IconProps) => {
  if (!IconComponent) return <Smile size={size} className={className} {...props} />;
  return <IconComponent size={size} className={className} {...props} />;
};
