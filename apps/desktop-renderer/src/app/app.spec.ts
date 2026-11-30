import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  it('renders the workspace structure that themes and plugins rely on', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('.workspace .workspace-split.mod-root')).not.toBeNull();
    expect(root.querySelector('.workspace-ribbon')).not.toBeNull();
    expect(root.querySelector('.status-bar')).not.toBeNull();
  });
});
