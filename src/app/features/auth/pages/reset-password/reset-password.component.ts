import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { IconifyIconComponent } from '../../../../shared/components/iconify-icon/iconify-icon.component';

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, IconifyIconComponent],
  templateUrl: './reset-password.component.html',
})
export class ResetPasswordComponent {
  private fb   = inject(FormBuilder);
  private auth = inject(AuthService);
  loading = signal(false);
  error   = signal('');
  success = signal(false);
  form = this.fb.group({ email: ['', [Validators.required, Validators.email]] });

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading.set(true);
    this.auth.resetPassword(this.form.value.email!).subscribe({
      next: () => { this.loading.set(false); this.success.set(true); },
      error: (err) => { this.loading.set(false); this.error.set(err?.error?.detail ?? 'Error al enviar el correo.'); }
    });
  }
}
