import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { ModalService } from '../../../core/services/modal.service';
import { BlockButtonComponent } from './block-button.component';

describe('BlockButtonComponent', () => {
  let fixture: ComponentFixture<BlockButtonComponent>;
  let component: BlockButtonComponent;
  let http: HttpTestingController;
  let confirm: jasmine.Spy;
  const url = `${environment.apiUrl}/blocks`;

  beforeEach(() => {
    confirm = jasmine.createSpy().and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [BlockButtonComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ModalService, useValue: { confirm } }],
    });
    fixture = TestBed.createComponent(BlockButtonComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function target(userId = 87): void {
    fixture.componentRef.setInput('currentUserId', 12);
    fixture.componentRef.setInput('userId', userId);
    fixture.detectChanges();
  }

  it('oculta la acción sin identidad válida o para uno mismo', () => {
    target(0);
    http.expectNone(url);
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
    fixture.componentRef.setInput('userId', 12);
    fixture.detectChanges();
    http.expectNone(url);
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('confirma antes de bloquear y permite desbloquear el mismo users.id', async () => {
    target();
    http.expectOne(url).flush([{ user_id: 44, created_at: '2026-12-28T00:00:00Z' }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Bloquear usuario');
    await component.toggle();
    expect(confirm).toHaveBeenCalled();
    const block = http.expectOne(`${url}/87`);
    expect(block.request.method).toBe('POST');
    block.flush(null, { status: 204, statusText: 'No Content' });
    expect(component.blocked()).toBeTrue();
    await component.toggle();
    const unblock = http.expectOne(`${url}/87`);
    expect(unblock.request.method).toBe('DELETE');
    unblock.flush(null, { status: 204, statusText: 'No Content' });
    expect(component.blocked()).toBeFalse();
  });

  it('no envía POST al cancelar la confirmación', async () => {
    confirm.and.resolveTo(false);
    target();
    http.expectOne(url).flush([]);
    await component.toggle();
    http.expectNone(`${url}/87`);
    expect(component.blocked()).toBeFalse();
  });

  it('no supone que está desbloqueado si falla la consulta o llega una respuesta inválida', () => {
    target();
    http.expectOne(url).flush('falló', { status: 503, statusText: 'Unavailable' });
    expect(component.blocked()).toBeNull();
    expect(component.loadError()).toBeTrue();
    component.load();
    http.expectOne(url).flush([{ user_id: 87 }]);
    expect(component.blocked()).toBeNull();
    expect(component.loadError()).toBeTrue();
  });

  it('no informa éxito ante un fallo de mutación y exige volver a consultar', async () => {
    target();
    http.expectOne(url).flush([]);
    await component.toggle();
    http.expectOne(`${url}/87`).flush('falló', { status: 500, statusText: 'Error' });
    expect(component.blocked()).toBeNull();
    expect(component.loadError()).toBeTrue();
    expect(component.actionError()).toContain('No se pudo confirmar');
  });

  it('no aplica la confirmación si se cambió de interlocutor', async () => {
    let resolve!: (value: boolean) => void;
    confirm.and.returnValue(new Promise<boolean>(r => resolve = r));
    target();
    http.expectOne(url).flush([]);
    const pending = component.toggle();
    fixture.componentRef.setInput('userId', 99);
    fixture.detectChanges();
    http.expectOne(url).flush([{ user_id: 99, created_at: '2026-12-28' }]);
    resolve(true);
    await pending;
    http.expectNone(`${url}/87`);
    expect(component.blocked()).toBeTrue();
  });
});