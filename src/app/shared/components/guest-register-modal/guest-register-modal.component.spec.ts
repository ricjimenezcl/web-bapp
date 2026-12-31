import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { GuestRegisterModalComponent } from './guest-register-modal.component';

describe('GuestRegisterModalComponent', () => {
  let router: jasmine.SpyObj<Router>;

  beforeEach(() => {
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    router.navigate.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [{ provide: Router, useValue: router }],
    });
  });

  it('conserva rol proveedor al ir al registro', () => {
    const modal = TestBed.runInInjectionContext(() => new GuestRegisterModalComponent());
    modal.role = 'provider';

    modal.goTo('register');

    expect(router.navigate).toHaveBeenCalledWith(['/auth/login'], {
      queryParams: { tab: 'register', role: 'provider' },
    });
  });

  it('conserva rol cliente al ir al registro', () => {
    const modal = TestBed.runInInjectionContext(() => new GuestRegisterModalComponent());
    modal.role = 'client';

    modal.goTo('register');

    expect(router.navigate).toHaveBeenCalledWith(['/auth/login'], {
      queryParams: { tab: 'register', role: 'client' },
    });
  });
});
