import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { SocialAuthService } from '@abacritt/angularx-social-login';

import { LoginComponent } from './login.component';
import { AuthService } from '../../../../core/services/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { ContentFilterService } from '../../../../shared/services/content-filter.service';
import { ModalService } from '../../../../core/services/modal.service';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let component: LoginComponent;
  let previousGuestRole: string | null;
  let routeQueryParamGet: jasmine.Spy;
  let additionalFixtures: ComponentFixture<LoginComponent>[];

  beforeEach(async () => {
    previousGuestRole = localStorage.getItem('bapp_user_role');
    localStorage.removeItem('bapp_user_role');
    additionalFixtures = [];
    routeQueryParamGet = jasmine.createSpy('get').and.returnValue(null);
    await TestBed.configureTestingModule({
      imports: [LoginComponent, HttpClientTestingModule],
      providers: [
        {
          provide: AuthService,
          useValue: {
            login: jasmine.createSpy('login').and.returnValue(of({ role: 'CLIENT', status: 'ACTIVE' })),
            getLoginRoles: jasmine.createSpy('getLoginRoles').and.returnValue(of({ roles: ['CLIENT'] })),
            registerClient: jasmine.createSpy('registerClient').and.returnValue(of({})),
            registerProvider: jasmine.createSpy('registerProvider').and.returnValue(of({})),
            navigateAfterLogin: jasmine.createSpy('navigateAfterLogin'),
            logout: jasmine.createSpy('logout'),
            sendVerificationEmail: jasmine.createSpy('sendVerificationEmail').and.returnValue(of({}))
          }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: routeQueryParamGet
              }
            }
          }
        },
        {
          provide: SocialAuthService,
          useValue: {
            authState: of(null),
            signIn: jasmine.createSpy('signIn')
          }
        },
        {
          provide: CategoryService,
          useValue: {
            getMainCategories: jasmine.createSpy('getMainCategories').and.returnValue(of({ categories: [] })),
            getServicesByCategory: jasmine.createSpy('getServicesByCategory').and.returnValue(of({ services: [] }))
          }
        },
        {
          provide: ContentFilterService,
          useValue: {
            checkContent: jasmine.createSpy('checkContent').and.returnValue(of({ allowed: true }))
          }
        },
        {
          provide: ModalService,
          useValue: {
            success: jasmine.createSpy('success').and.resolveTo(true),
            warning: jasmine.createSpy('warning').and.resolveTo(true),
            error: jasmine.createSpy('error').and.resolveTo(true)
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    additionalFixtures.forEach(extraFixture => extraFixture.destroy());
    if (previousGuestRole === null) localStorage.removeItem('bapp_user_role');
    else localStorage.setItem('bapp_user_role', previousGuestRole);
  });

  it('debe pedir elegir el perfil antes de mostrar el formulario de registro', () => {
    component.showAuthModal('register');

    expect(component.activeTab()).toBe('register');
    expect(component.showRegisterProfileChoice()).toBeTrue();

    component.selectRegisterProfile('provider');

    expect(component.registerRole()).toBe('provider');
    expect(component.showRegisterProfileChoice()).toBeFalse();
  });

  it('abre el formulario de registro de proveedor al recibir rol provider', () => {
    component.showAuthModal('register', 'provider');

    expect(component.showModal()).toBeTrue();
    expect(component.activeTab()).toBe('register');
    expect(component.registerRole()).toBe('provider');
    expect(component.showRegisterProfileChoice()).toBeFalse();
  });

  it('el enlace de invitado provider abre el modal de registro de proveedor', () => {
    routeQueryParamGet.and.callFake((key: string) => ({ tab: 'register', role: 'provider' }[key] ?? null));
    const providerFixture = TestBed.createComponent(LoginComponent);
    additionalFixtures.push(providerFixture);
    providerFixture.detectChanges();

    expect(providerFixture.componentInstance.showModal()).toBeTrue();
    expect(providerFixture.componentInstance.registerRole()).toBe('provider');
    expect(providerFixture.componentInstance.showRegisterProfileChoice()).toBeFalse();
  });

  it('el enlace de invitado client abre el modal de registro de cliente', () => {
    routeQueryParamGet.and.callFake((key: string) => ({ tab: 'register', role: 'client' }[key] ?? null));
    const clientFixture = TestBed.createComponent(LoginComponent);
    additionalFixtures.push(clientFixture);
    clientFixture.detectChanges();

    expect(clientFixture.componentInstance.showModal()).toBeTrue();
    expect(clientFixture.componentInstance.registerRole()).toBe('client');
    expect(clientFixture.componentInstance.showRegisterProfileChoice()).toBeFalse();
  });

  it('el CTA de proveedor navega al dashboard invitado sin abrir registro', () => {
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    const providerCta = fixture.nativeElement.querySelector('.hero-idea-slide .hero-idea-cta') as HTMLButtonElement;
    providerCta.click();

    expect(localStorage.getItem('bapp_user_role')).toBe('provider');
    expect(router.navigate).toHaveBeenCalledWith(['/guest/provider-dashboard']);
    expect(component.showModal()).toBeFalse();
  });

  it('el CTA de cliente navega a categorías invitadas y conserva el flujo existente', () => {
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    const clientCta = fixture.nativeElement.querySelectorAll('.hero-idea-slide .hero-idea-cta')[1] as HTMLButtonElement;
    clientCta.click();

    expect(localStorage.getItem('bapp_user_role')).toBe('client');
    expect(router.navigate).toHaveBeenCalledWith(['/guest/categories']);
    expect(component.showModal()).toBeFalse();
  });
});
