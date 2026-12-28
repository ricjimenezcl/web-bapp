import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ClientHomeComponent } from './client-home.component';
import { environment } from '../../../../../environments/environment';
import { BookingService } from '../../../../core/services/booking.service';
import { NotificationStateService } from '../../../../core/services/notification-state.service';

describe('ClientHomeComponent', () => {
  let fixture: ComponentFixture<ClientHomeComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ClientHomeComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: BookingService, useValue: { getClientBookings: () => of([]) } },
        {
          provide: NotificationStateService,
          useValue: {
            notifications: signal([]),
            unreadCount: signal(0),
            loadNotifications: () => {},
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ClientHomeComponent);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('debe cargar el dashboard usando la base de la API configurada', () => {
    fixture.detectChanges();

    const searchReq = httpMock.expectOne(`${environment.apiUrl}/users/me/search-stats`);
    expect(searchReq.request.method).toBe('GET');
    searchReq.flush({ searches_today: 2, daily_limit: 3 });

    const planReq = httpMock.expectOne(`${environment.apiUrl}/transactions/me`);
    expect(planReq.request.method).toBe('GET');
    planReq.flush([]);

    expect(fixture.componentInstance.searchesToday()).toBe(2);
  });

  it('debe normalizar una respuesta de plan como objeto', () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/users/me/search-stats`).flush({ searches_today: 0, daily_limit: 3 });

    const planReq = httpMock.expectOne(`${environment.apiUrl}/transactions/me`);
    planReq.flush({
      items: [],
    });

    expect(fixture.componentInstance.activePlan()).toBeNull();
  });

  it('debe conservar las notificaciones vacías del estado mock', () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/users/me/search-stats`).flush({ searches_today: 0, daily_limit: 3 });
    httpMock.expectOne(`${environment.apiUrl}/transactions/me`).flush([]);

    expect(fixture.componentInstance.messages()).toEqual([]);
  });
});
