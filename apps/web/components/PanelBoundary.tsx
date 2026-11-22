/**
 * ONE FAILED PANEL NEVER BLANKS A PAGE (Update 5, Prompt 15j).
 *
 * An error while a panel renders — a Connected rail, Needs you — is caught
 * here and shown as "Could not be read — Retry" in that panel's place; the
 * page around it stands. Retry re-reads the page's server parts
 * (`router.refresh()`), so only what failed is read again.
 */
'use client';

import { Component, type ReactNode } from 'react';

import { PanelRetry } from './PanelRetry';

export class PanelBoundary extends Component<{ children: ReactNode; testid?: string }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <div className="conn__unread conn__unread--all" role="status" data-testid={this.props.testid ?? 'panel-failed'}>
          Could not be read <PanelRetry />
        </div>
      );
    }
    return this.props.children;
  }
}
