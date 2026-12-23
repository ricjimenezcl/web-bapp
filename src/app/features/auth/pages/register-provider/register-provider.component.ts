import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { RouterLink, Router } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { CustomValidators } from '../../../../shared/validators/custom-validators';
import { formatChileanPhone, formatChileanRUT, normalizeChileanPhoneForBackend, normalizeChileanRUTForBackend } from '../../../../shared/utils/form-formatters';
import { ModalService } from '../../../../core/services/modal.service';
import { IconifyIconComponent } from '../../../../shared/components/iconify-icon/iconify-icon.component';

function passwordMatch(ctrl: AbstractControl): ValidationErrors | null {
  const p = ctrl.get('password'), c = ctrl.get('confirmPassword');
  if (!p || !c) return null;
  return p.value === c.value ? null : { passwordMismatch: true };
}


@Component({
  selector: 'app-register-provider',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, IconifyIconComponent],
  templateUrl: './register-provider.component.html',
})
export class RegisterProviderComponent {
  private fb   = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);
  private modal = inject(ModalService);

  loading  = signal(false);
  error    = signal('');
  success  = signal(false);
  showPass = signal(false);

  form = this.fb.group({
    full_name:       ['', [Validators.required, Validators.minLength(3)]],
    email:           ['', [Validators.required, Validators.email]],
    phone:           ['', [Validators.required, CustomValidators.phone()]],
    run:             ['', [Validators.required, CustomValidators.rut()]],
    password:        ['', [Validators.required, Validators.minLength(8), CustomValidators.passwordComplexity()]],
    confirmPassword: ['', Validators.required],
    terms_accepted:  [false, Validators.requiredTrue],
  }, { validators: passwordMatch });

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading.set(true);
    this.error.set('');

    const v = this.form.value;
    const normalizedRun = normalizeChileanRUTForBackend(v.run ?? '');
    this.auth.registerProvider({
      full_name:      v.full_name!,
      email:          v.email!,
      phone:          normalizeChileanPhoneForBackend(v.phone ?? ''),
      password:       v.password!,
      terms_accepted: !!v.terms_accepted,
      run:            normalizedRun || undefined,
    }).subscribe({
      next: () => {
        this.loading.set(false);
        this.success.set(true);
        setTimeout(() => this.router.navigate(['/auth/login']), 2000);
      },
      error: (err) => {
        this.loading.set(false);
        const detail = err?.error?.detail;
        if (detail && typeof detail === 'object' && detail.code === 'EMAIL_ALREADY_REGISTERED_UNVERIFIED') {
          void this.modal.warning(
            detail.message || 'Ya existe una cuenta con este correo, pero aún no ha sido validada. Te enviamos un nuevo correo de verificación.',
            'Cuenta pendiente de verificación'
          );
          return;
        }
        this.error.set(this.getApiErrorMessage(err, 'Error al registrarse. Inténtalo de nuevo.'));
      }
    });
  }

  get f() { return this.form.controls; }

  getPasswordError(): string {
    const control = this.f['password'];
    if (!control.touched || !control.errors) return '';
    if (control.errors['required']) return 'La contraseña es requerida';
    if (control.errors['minlength']) return 'La contraseña debe tener al menos 8 caracteres';
    if (control.errors['missingUppercase']) return 'La contraseña debe contener al menos una mayúscula';
    if (control.errors['missingLowercase']) return 'La contraseña debe contener al menos una minúscula';
    if (control.errors['missingNumber']) return 'La contraseña debe contener al menos un número';
    return 'Contraseña inválida';
  }

  private getApiErrorMessage(err: any, fallback: string): string {
    if (err?.status === 429) {
      return 'Demasiados intentos fallidos. Por favor espera antes de volver a intentarlo.';
    }
    const response = err?.error;
    const detail = response?.detail;
    if (typeof detail === 'string' && detail.trim()) {
      // Mapeo de errores conocidos del backend a mensajes descriptivos en español
      if (detail === 'Email already registered') return 'Este correo ya se encuentra registrado';
      if (detail === 'RUN already registered') return 'Este RUT ya se encuentra registrado';
      if (detail === 'Phone already registered') return 'Este teléfono ya se encuentra registrado';

      const loweredDetail = detail.toLowerCase();
      if (loweredDetail.includes('sqlalchemy') || loweredDetail.includes('insert into') || loweredDetail.includes('asyncpg')) {
        return 'Error interno al crear la cuenta. Inténtalo nuevamente en unos minutos.';
      }
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      return detail[0]?.msg ?? fallback;
    }
    if (Array.isArray(response?.errors) && response.errors.length > 0) {
      return response.errors[0]?.message ?? fallback;
    }
    return fallback;
  }

  onPhoneInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const formatted = formatChileanPhone(input.value);
    input.value = formatted;
    this.form.get('phone')?.setValue(formatted, { emitEvent: false });
  }

  onRutInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const formatted = formatChileanRUT(input.value);
    input.value = formatted;
    this.form.get('run')?.setValue(formatted, { emitEvent: false });
  }

  onRutKeydown(event: KeyboardEvent): void {
    if (event.key === '.' || event.key === ' ') {
      event.preventDefault();
    }
  }
}
