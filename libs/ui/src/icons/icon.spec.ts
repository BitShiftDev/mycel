import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Icon } from './icon';

@Component({ imports: [Icon], template: `<span class="host" myIcon="x"></span>` })
class Host {}

describe('Icon', () => {
  it('draws from the own icon set while no vault is open', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();

    const svg = (fixture.nativeElement as HTMLElement).querySelector('.host > svg.svg-icon.x');
    expect(svg).not.toBeNull();
  });
});
