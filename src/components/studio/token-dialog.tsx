import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import { Switch } from '@/components/ui/switch';
import type { TokenConfig } from '@/types/sticker';

export interface TokenDialogProps {
  open: boolean;
  tokenConfig: TokenConfig;
  onOpenChange: (open: boolean) => void;
  onSave: (token: string, remember: boolean) => void;
  onClear: () => void;
  onSkip: () => void;
}

interface TokenDialogFormProps {
  tokenConfig: TokenConfig;
  onOpenChange: (open: boolean) => void;
  onSave: (token: string, remember: boolean) => void;
  onClear: () => void;
  onSkip: () => void;
}

function TokenDialogForm({
  tokenConfig,
  onOpenChange,
  onSave,
  onClear,
  onSkip,
}: TokenDialogFormProps) {
  const tokenInputId = useId();
  const rememberId = useId();

  const [draftToken, setDraftToken] = useState(tokenConfig.token);
  const [draftRemember, setDraftRemember] = useState(tokenConfig.rememberToken);
  const [showToken, setShowToken] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(draftToken.trim(), draftRemember);
    onOpenChange(false);
  };

  const handleClear = () => {
    onClear();
    setDraftToken('');
    onOpenChange(false);
  };

  const handleSkip = () => {
    onSkip();
    onOpenChange(false);
  };

  const hasSavedToken = Boolean(tokenConfig.token.trim());

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={tokenInputId}>Token</FieldLabel>
          <InputGroup>
            <InputGroupInput
              id={tokenInputId}
              type={showToken ? 'text' : 'password'}
              value={draftToken}
              onChange={(e) => setDraftToken(e.target.value)}
              placeholder="123456:ABC-DEF..."
              autoComplete="off"
              spellCheck={false}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                onClick={() => setShowToken((prev) => !prev)}
                aria-label={showToken ? '隐藏' : '显示'}
              >
                {showToken ? <EyeOffIcon /> : <EyeIcon />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </Field>
        <Field orientation="horizontal">
          <FieldLabel htmlFor={rememberId}>本地保存</FieldLabel>
          <Switch id={rememberId} checked={draftRemember} onCheckedChange={setDraftRemember} />
        </Field>
      </FieldGroup>
      <DialogFooter>
        {hasSavedToken && (
          <Button type="button" variant="ghost" onClick={handleClear} className="sm:mr-auto">
            清除
          </Button>
        )}
        <Button type="button" variant="outline" onClick={handleSkip}>
          跳过
        </Button>
        <Button type="submit" disabled={!draftToken.trim()}>
          保存
        </Button>
      </DialogFooter>
    </form>
  );
}

export function TokenDialog({
  open,
  tokenConfig,
  onOpenChange,
  onSave,
  onClear,
  onSkip,
}: TokenDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Bot Token</DialogTitle>
          <DialogDescription className="sr-only">Telegram Bot Token 设置</DialogDescription>
        </DialogHeader>
        {open && (
          <TokenDialogForm
            tokenConfig={tokenConfig}
            onOpenChange={onOpenChange}
            onSave={onSave}
            onClear={onClear}
            onSkip={onSkip}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
