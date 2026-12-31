import { signal } from '@angular/core';
import { AddServiceComponent } from './add-service.component';

describe('AddServiceComponent — proveedor invitado', () => {
  function createGuestComponent(missingFields: string[] = []) {
    const component = Object.create(AddServiceComponent.prototype) as AddServiceComponent;
    const form = {
      pending: false,
      markAllAsTouched: jasmine.createSpy('markAllAsTouched'),
    };
    const createService = jasmine.createSpy('createService');

    Object.assign(component, {
      isGuestMode: signal(true),
      identityCheckDone: signal(false),
      showIdentityGate: signal(false),
      showPaymentGate: signal(false),
      form,
      guestRegisterModalOpen: signal(false),
      getMissingFieldLabels: () => missingFields,
      providerSvc: { createService },
    });

    return { component, createService, form };
  }

  it('un formulario válido abre registro de proveedor y no crea el servicio', async () => {
    const { component, createService, form } = createGuestComponent();

    await component.submit();

    expect(form.markAllAsTouched).toHaveBeenCalled();
    expect(component.guestRegisterModalOpen()).toBeTrue();
    expect(createService).not.toHaveBeenCalled();
  });

  it('un formulario incompleto muestra validación antes del modal de registro', async () => {
    const { component, createService } = createGuestComponent(['Nombre del servicio', 'Ubicación exacta']);
    const warning = jasmine.createSpy('warning').and.resolveTo();
    Object.assign(component, { modal: { warning } });

    await component.submit();

    expect(warning).toHaveBeenCalledWith(
      'Antes de guardar, completa: Nombre del servicio, Ubicación exacta.',
      'Faltan datos por completar',
    );
    expect(component.guestRegisterModalOpen()).toBeFalse();
    expect(createService).not.toHaveBeenCalled();
  });
});
