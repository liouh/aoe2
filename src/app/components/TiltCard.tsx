"use client";

import React from "react";

interface TiltCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  maxRotation?: number;
  perspective?: number;
  scale?: number;
}

export const TiltCard: React.FC<TiltCardProps> = ({
  children,
  className = "",
  maxRotation: _maxRotation,
  perspective: _perspective,
  scale: _scale,
  style,
  ...rest
}) => {
  return (
    <div
      className={`${className} w-full h-full flex-1`}
      style={style}
      {...rest}
    >
      {children}
    </div>
  );
};
