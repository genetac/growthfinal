'use client';
import { useEffect } from 'react';
export function WorkspaceNavigation() {
  useEffect(() => { void import('../workspace-links.js'); }, []);
  return null;
}
